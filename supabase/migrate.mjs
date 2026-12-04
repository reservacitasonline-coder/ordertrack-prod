#!/usr/bin/env node
/**
 * supabase/migrate.mjs
 * Ejecutor idempotente de migraciones SQL versionadas usando la Management API oficial de Supabase.
 *
 * Variables de entorno requeridas (en entorno o .env.local):
 *   - SUPABASE_ACCESS_TOKEN  (Personal Access Token sbp_...)
 *   - SUPABASE_PROJECT_REF   (opcional si existe NEXT_PUBLIC_SUPABASE_URL)
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve, join } from 'node:path';

function loadEnvFallback() {
  const out = {};
  for (const fname of ['.env.local', '.env']) {
    const p = resolve(process.cwd(), fname);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)$/);
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
    break;
  }
  return out;
}

const fileEnv = loadEnvFallback();
const token = process.env.SUPABASE_ACCESS_TOKEN || fileEnv.SUPABASE_ACCESS_TOKEN || '';
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || fileEnv.NEXT_PUBLIC_SUPABASE_URL || '';
const projectRefFromUrl = supabaseUrl.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/i)?.[1] || '';
const projectRef = process.env.SUPABASE_PROJECT_REF || fileEnv.SUPABASE_PROJECT_REF || projectRefFromUrl;

if (!token) {
  console.error('Error: falta SUPABASE_ACCESS_TOKEN en las variables de entorno o .env.local');
  process.exit(1);
}
if (!projectRef || !/^[a-z0-9]{10,40}$/i.test(projectRef)) {
  console.error('Error: no se pudo determinar un SUPABASE_PROJECT_REF válido');
  process.exit(1);
}

const endpoint = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;

async function runSql(query) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(`Supabase API HTTP ${res.status}: ${text.slice(0, 400)}`);
  }

  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function main() {
  const forceAll = process.argv.includes('--force');
  const migrationsDir = resolve(process.cwd(), 'supabase', 'migrations');

  if (!existsSync(migrationsDir)) {
    console.log('No existe carpeta supabase/migrations; nada que aplicar.');
    return;
  }

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  if (files.length === 0) {
    console.log('No hay archivos .sql en supabase/migrations.');
    return;
  }

  // 1. Asegurar tabla de control con RLS habilitado (sin acceso público)
  await runSql(`
    CREATE TABLE IF NOT EXISTS public._ordertrack_migrations (
      filename TEXT PRIMARY KEY,
      checksum TEXT NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    ALTER TABLE public._ordertrack_migrations ENABLE ROW LEVEL SECURITY;
  `);

  const appliedRows = await runSql(
    `SELECT filename, checksum FROM public._ordertrack_migrations ORDER BY filename ASC;`
  );
  const appliedMap = new Map(
    Array.isArray(appliedRows) ? appliedRows.map((r) => [r.filename, r.checksum]) : []
  );

  let appliedCount = 0;

  for (const filename of files) {
    const fullPath = join(migrationsDir, filename);
    const sql = readFileSync(fullPath, 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');

    if (!forceAll && appliedMap.has(filename)) {
      console.log(`  [omitida] ${filename} (ya registrada)`);
      continue;
    }

    console.log(`  [aplicando] ${filename}...`);
    await runSql(sql);

    const safeFile = filename.replace(/'/g, "''");
    await runSql(`
      INSERT INTO public._ordertrack_migrations (filename, checksum, applied_at)
      VALUES ('${safeFile}', '${checksum}', NOW())
      ON CONFLICT (filename) DO UPDATE
        SET checksum = EXCLUDED.checksum,
            applied_at = NOW();
    `);

    appliedCount += 1;
    console.log(`  [ok] ${filename}`);
  }

  // Recargar caché de esquema de PostgREST para exponer columnas y RPCs de inmediato
  if (appliedCount > 0) {
    await runSql(`NOTIFY pgrst, 'reload schema';`);
  }

  console.log(`Migraciones finalizadas (${appliedCount} aplicada(s), ${files.length} total en repo).`);
}

main().catch((err) => {
  console.error('Fallo ejecutando migraciones:', err.message);
  process.exit(1);
});
