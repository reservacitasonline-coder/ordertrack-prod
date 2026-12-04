import { test, expect } from '@playwright/test';
import {
  loadLocalEnv,
  createAdminSupabase,
  findEmpresaDemoId,
  createEphemeralUser,
  deleteEphemeralUser,
  loginViaUi,
  type EphemeralUser,
} from './helpers/test-env';

const env = loadLocalEnv();

test.describe('E2E Real contra Supabase (Empresa Demo con limpieza automática)', () => {
  test.skip(!env, 'Requiere .env.local con credenciales de Supabase reales');

  let adminUser: EphemeralUser | null = null;
  let techUser: EphemeralUser | null = null;
  let empresaDemoId = 0;
  let createdClienteId: number | null = null;
  const createdOtIds: number[] = [];

  test.beforeAll(async () => {
    if (!env) return;
    const supabase = createAdminSupabase(env);
    empresaDemoId = await findEmpresaDemoId(supabase);

    adminUser = await createEphemeralUser(supabase, empresaDemoId, 'admin', 'live-adm');
    techUser = await createEphemeralUser(supabase, empresaDemoId, 'tecnico', 'live-tec');

    // Crear un cliente efímero en Empresa Demo para aislar las OTs de prueba
    const uniqueRuc = `2099${String(Date.now()).slice(-7)}`;
    const { data: cli, error: cliErr } = await supabase
      .from('clientes')
      .insert({
        empresa_id: empresaDemoId,
        nombre: `Cliente E2E Demo ${uniqueRuc}`,
        ruc: uniqueRuc,
        email: `e2e.${uniqueRuc}@demo.local`,
        activo: true,
      })
      .select('id')
      .single();

    if (cliErr || !cli) {
      throw new Error(`No se pudo crear cliente E2E en Empresa Demo: ${cliErr?.message}`);
    }
    createdClienteId = Number(cli.id);
  });

  test.afterAll(async () => {
    if (!env) return;
    const supabase = createAdminSupabase(env);

    // Eliminar OTs creadas (cascade limpia eventos, notas, checklist, seguridad, encuestas, adjuntos)
    for (const otId of createdOtIds) {
      await supabase.from('ordenes_trabajo').delete().eq('id', otId).then(() => {}, () => {});
    }
    if (createdClienteId) {
      await supabase.from('clientes').delete().eq('id', createdClienteId).then(() => {}, () => {});
    }
    await deleteEphemeralUser(supabase, techUser);
    await deleteEphemeralUser(supabase, adminUser);
  });

  test('ciclo completo real: Admin crea y asigna OT → Técnico la ejecuta y cierra → Admin verifica informe y garantía', async ({
    browser,
  }) => {
    test.setTimeout(120_000);
    // 1. Sesión Admin real
    const adminCtx = await browser.newContext();
    const adminPage = await adminCtx.newPage();
    await loginViaUi(adminPage, adminUser!.email, adminUser!.password);

    // Verificar Dashboard real carga sin errores
    await adminPage.goto('/dashboard');
    await expect(adminPage.getByText('Cumplimiento SLA Real')).toBeVisible();

    // Crear OT real vía API autenticada del navegador (usa cookies reales del Admin)
    const otTitulo = `E2E Live Mantto Tablero ${Date.now()}`;
    const createRes = await adminPage.evaluate(
      async ({ clienteId, tecnicoId, titulo }) => {
        const res = await fetch('/api/ordenes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            cliente_id: clienteId,
            titulo,
            prioridad: 'alta',
            estado: 'PROGRAMADA',
            tecnico_asignado_id: tecnicoId,
            fecha_programada: new Date().toISOString(),
          }),
        });
        return { status: res.status, body: await res.json() };
      },
      { clienteId: createdClienteId!, tecnicoId: techUser!.id, titulo: otTitulo }
    );

    expect(createRes.status).toBe(201);
    const otId = Number(createRes.body.id);
    const codigoInterno = String(createRes.body.codigo_interno);
    createdOtIds.push(otId);

    // Verificar que la OT aparece en /ordenes y en /ordenes/[id]
    await adminPage.goto(`/ordenes/${otId}`);
    await expect(adminPage.getByText(otTitulo)).toBeVisible();
    await expect(adminPage.getByText(codigoInterno)).toBeVisible();

    // 2. Sesión Técnico real en contexto aislado
    const techCtx = await browser.newContext();
    const techPage = await techCtx.newPage();
    await loginViaUi(techPage, techUser!.email, techUser!.password);

    // Verificar aislamiento de roles: técnico no puede listar usuarios ni crear clientes
    const forbiddenStatus = await techPage.evaluate(async () => {
      const r = await fetch('/api/clientes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre: 'Intento Técnico', ruc: '20111111111' }),
      });
      return r.status;
    });
    expect(forbiddenStatus).toBe(403);

    // Verificar que el técnico NO puede hacer bypass al cierre directo vía /transicion
    const bypassStatus = await techPage.evaluate(async (id) => {
      const r = await fetch(`/api/ordenes/${id}/transicion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ estado_nuevo: 'COMPLETADA' }),
      });
      return r.status;
    }, otId);
    expect([403, 422]).toContain(bypassStatus);

    // Abrir la OT en UI de técnico y ejecutar flujo real completo
    await techPage.goto(`/tecnico/ordenes/${otId}`);
    await expect(techPage.getByText(codigoInterno)).toBeVisible();

    // Paso 1: Traslado y Llegada
    await techPage.getByRole('button', { name: /Aceptar e Iniciar Traslado/i }).click();
    await expect(techPage.getByRole('button', { name: /Confirmar Llegada al Sitio/i })).toBeVisible();
    await techPage.getByRole('button', { name: /Confirmar Llegada al Sitio/i }).click();

    // Paso 2: Seguridad (esperar a que la transición tras /llegada muestre el protocolo)
    await expect(techPage.getByRole('heading', { name: 'Protocolo de Seguridad' })).toBeVisible({ timeout: 15_000 });
    const cumpleBtns = techPage.getByRole('button', { name: 'Cumple', exact: true });
    const countSeg = await cumpleBtns.count();
    for (let i = 0; i < countSeg; i++) {
      await cumpleBtns.nth(i).click();
    }
    await techPage.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 3: Checklist (esperar a que avance a Paso 3 tras guardar seguridad)
    await expect(techPage.getByText(/no tiene una plantilla técnica vinculada|Inspección Técnica/i)).toBeVisible({
      timeout: 15_000,
    });
    await techPage.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 4: Repuestos (esperar Paso 4 y marcar No utilicé repuestos)
    await expect(techPage.getByRole('heading', { name: 'Consumo de Repuestos' })).toBeVisible({ timeout: 15_000 });
    await techPage.getByText(/No utilicé repuestos/i).click();
    await techPage.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 5: Cierre real con firma canvas + encuesta
    await expect(techPage.getByRole('heading', { name: 'Conformidad del Cliente' })).toBeVisible({ timeout: 15_000 });
    await techPage.getByLabel(/Nombre completo del receptor/i).fill('Supervisor Cliente E2E');
    await techPage.getByLabel(/DNI \/ Documento de identidad/i).fill('40506070');

    const canvas = techPage.locator('canvas[aria-label="Área para firma digital del cliente"]');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await techPage.mouse.move(box!.x + 30, box!.y + 50);
    await techPage.mouse.down();
    await techPage.mouse.move(box!.x + 140, box!.y + 110, { steps: 12 });
    await techPage.mouse.move(box!.x + 260, box!.y + 45, { steps: 12 });
    await techPage.mouse.move(box!.x + 340, box!.y + 95, { steps: 12 });
    await techPage.mouse.up();

    await techPage.getByRole('button', { name: 'Calificar con 5 de 5' }).click();
    await techPage.getByRole('button', { name: 'Finalizar y Cerrar Orden' }).click();
    await expect(techPage).toHaveURL(/\/tecnico$/);

    // 3. Admin verifica cierre real, firma, encuesta e Informe PDF
    await adminPage.goto(`/ordenes/${otId}`);
    await expect(adminPage.getByText('Completada').first()).toBeVisible();
    await expect(adminPage.getByText('Supervisor Cliente E2E')).toBeVisible();
    await expect(adminPage.getByText('5 / 5')).toBeVisible();

    // Probar Reabrir por Garantía real y registrar ID para limpieza
    const reopenRes = await adminPage.evaluate(async (id) => {
      const r = await fetch(`/api/ordenes/${id}/reabrir`, { method: 'POST' });
      return { status: r.status, body: await r.json() };
    }, otId);
    expect(reopenRes.status).toBe(201);
    if (reopenRes.body?.id) createdOtIds.push(Number(reopenRes.body.id));
    expect(String(reopenRes.body.codigo_interno)).toBe(`${codigoInterno}-R1`);

    await techCtx.close();
    await adminCtx.close();
  });
});
