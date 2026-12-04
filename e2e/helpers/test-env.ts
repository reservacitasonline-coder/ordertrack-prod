import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Page } from '@playwright/test';

export interface EnvConfig {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
}

export function loadLocalEnv(): EnvConfig | null {
  const vars: Record<string, string> = {};
  for (const fname of ['.env.local', '.env']) {
    try {
      const content = readFileSync(resolve(process.cwd(), fname), 'utf8');
      for (const line of content.split('\n')) {
        const match = line.match(/^\s*([^#=\s]+)\s*=\s*(.*)$/);
        if (match) vars[match[1]] = match[2].replace(/^["']|["']$/g, '').trim();
      }
      break;
    } catch {
      // ignore missing file
    }
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || vars.NEXT_PUBLIC_SUPABASE_URL || '';
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || vars.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || vars.SUPABASE_SERVICE_ROLE_KEY || '';

  if (
    !supabaseUrl ||
    !anonKey ||
    !serviceRoleKey ||
    supabaseUrl.includes('placeholder') ||
    serviceRoleKey === 'placeholder'
  ) {
    return null;
  }

  return { supabaseUrl, anonKey, serviceRoleKey };
}

export function createAdminSupabase(env: EnvConfig): SupabaseClient {
  return createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export interface EphemeralUser {
  id: number;
  supabaseUid: string;
  email: string;
  password: string;
  rol: 'admin' | 'operador' | 'tecnico';
  empresaId: number;
}

export async function findEmpresaDemoId(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase
    .from('empresas')
    .select('id, nombre')
    .ilike('nombre', '%Demo%')
    .limit(1)
    .maybeSingle();
  if (data?.id) return Number(data.id);

  // Fallback to ID 3 as documented in plan.md
  const { data: emp3 } = await supabase.from('empresas').select('id').eq('id', 3).maybeSingle();
  if (emp3?.id) return Number(emp3.id);

  throw new Error('No se encontró la empresa de pruebas "Empresa Demo" en Supabase');
}

export async function createEphemeralUser(
  supabase: SupabaseClient,
  empresaId: number,
  rol: 'admin' | 'operador' | 'tecnico',
  prefix: string
): Promise<EphemeralUser> {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const email = `e2e.${prefix}.${unique}@ordertrack-test.local`;
  const password = `OtE2e!${unique}Aa1`;
  const nombre = `E2E ${rol.toUpperCase()} ${prefix}`;

  const { data: authCreated, error: authErr } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre },
  });
  if (authErr || !authCreated?.user) {
    throw new Error(`No se pudo crear usuario Auth E2E: ${authErr?.message}`);
  }

  const supabaseUid = authCreated.user.id;
  const { data: dbUser, error: dbErr } = await supabase
    .from('usuarios')
    .insert({
      supabase_uid: supabaseUid,
      empresa_id: empresaId,
      nombre,
      email,
      rol,
      activo: true,
    })
    .select('id')
    .single();

  if (dbErr || !dbUser) {
    await supabase.auth.admin.deleteUser(supabaseUid).catch(() => {});
    throw new Error(`No se pudo insertar usuario E2E en tabla usuarios: ${dbErr?.message}`);
  }

  return {
    id: Number(dbUser.id),
    supabaseUid,
    email,
    password,
    rol,
    empresaId,
  };
}

export async function deleteEphemeralUser(supabase: SupabaseClient, user: EphemeralUser | null): Promise<void> {
  if (!user) return;
  await supabase.from('usuarios').delete().eq('id', user.id).then(() => {}, () => {});
  await supabase.auth.admin.deleteUser(user.supabaseUid).catch(() => {});
}

export async function loginViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Correo corporativo').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: /Ingresar al sistema/i }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 20_000 });
}
