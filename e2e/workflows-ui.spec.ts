import { test, expect } from '@playwright/test';
import { installDeterministicApiMocks } from './helpers/fixtures';

test.describe('Flujos UI/UX Multi-Rol (Determinista sin mutar BD)', () => {
  test('Admin: Dashboard con SLA real, búsqueda rápida Ctrl+K, Agenda de Despacho, Políticas SLA, CSV, Informe PDF y Equipos', async ({
    page,
  }) => {
    const mockState = await installDeterministicApiMocks(page, 'admin');

    // Login real a través de /login (cookies SSR reales validadas por middleware.ts)
    await page.goto('/login');
    await page.getByLabel('Correo corporativo').fill('admin@empresa-demo.pe');
    await page.getByLabel('Contraseña', { exact: true }).fill('DemoPass123!');
    await page.getByRole('button', { name: /Ingresar al sistema/i }).click();
    await expect(page).toHaveURL(/\/dashboard/);

    // 1. Dashboard: verificar KPI Cumplimiento SLA Real y alerta SLA vencido
    await expect(page.getByText('Cumplimiento SLA Real')).toBeVisible();
    await expect(page.getByText('100%', { exact: true })).toBeVisible();
    await expect(page.getByText(/orden\(es\) activa\(s\) con SLA vencido/i)).toBeVisible();

    // 2. Búsqueda rápida Ctrl+K (Command Palette)
    await page.keyboard.press('Control+k');
    const searchBox = page.getByPlaceholder(/Buscar orden/i);
    await expect(searchBox).toBeVisible();
    await searchBox.fill('OT-00501');
    await expect(page.getByText(/OT-00501 — Mantenimiento preventivo/i)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(searchBox).not.toBeVisible();

    // 3. Órdenes: Tabla con columna SLA, políticas SLA y Agenda Despacho
    await page.goto('/ordenes');
    await expect(page.getByRole('link', { name: 'OT-00501' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Minera Andina S.A.' })).toBeVisible();

    // Abrir modal de Políticas SLA y guardar cambios
    await page.getByRole('button', { name: /Políticas SLA/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const criticaInput = page.getByLabel('SLA prioridad Crítica en horas');
    await criticaInput.fill('3');
    await page.getByRole('button', { name: 'Guardar políticas' }).click();
    await expect(page.getByText(/Políticas operativas y SLA guardados/i)).toBeVisible();
    expect(mockState.savedSlaConfig.critica).toBe(3);

    // Cambiar a vista Agenda Despacho
    await page.getByRole('tab', { name: /Agenda Despacho/i }).click();
    await expect(page.getByText('Técnico / Cuadrilla')).toBeVisible();
    await expect(page.getByText('Luis Quispe (Técnico)')).toBeVisible();

    // Volver a Lista y probar Exportar CSV
    await page.getByRole('tab', { name: 'Lista' }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Exportar CSV/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^ordertrack_ordenes_\d{4}-\d{2}-\d{2}\.csv$/);

    // 4. Detalle de OT cerrada: verificar botón Reabrir por Garantía y Portal PDF
    await page.goto('/ordenes/502');
    await expect(page.getByText('Calibración grupo electrógeno 150kVA')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reabrir por Garantía' })).toBeVisible();

    // Abrir Informe Técnico PDF y confirmar que existe el portal #ot-print-portal directo bajo <body>
    await page.getByRole('button', { name: 'Informe Técnico PDF' }).click();
    await expect(page.getByRole('dialog', { name: /Vista previa del Informe Técnico PDF/i })).toBeVisible();
    const portalDirectChild = await page.evaluate(() => {
      const el = document.getElementById('ot-print-portal');
      return Boolean(el && el.parentElement === document.body);
    });
    expect(portalDirectChild).toBe(true);
    await page.getByRole('button', { name: 'Volver al detalle' }).click();

    // 5. Equipos: verificar que el select usa valores válidos del enum Postgres (INOPERATIVO, no FUERA_DE_SERVICIO)
    await page.goto('/equipos');
    await expect(page.getByText('Tablero MT-01')).toBeVisible();
    await page.getByRole('button', { name: /Nuevo Equipo/i }).click();
    const estadoSelect = page.getByLabel('Estado Operativo');
    await expect(estadoSelect.locator('option[value="INOPERATIVO"]')).toHaveCount(1);
    await expect(estadoSelect.locator('option[value="FUERA_DE_SERVICIO"]')).toHaveCount(0);
  });

  test('Técnico: flujo completo de 5 pasos (Traslado → Seguridad → Checklist → Repuestos → Cierre con firma, encuesta y borrador local)', async ({
    page,
  }) => {
    const mockState = await installDeterministicApiMocks(page, 'tecnico');

    // Login como técnico
    await page.goto('/login');
    await page.getByLabel('Correo corporativo').fill('tecnico@empresa-demo.pe');
    await page.getByLabel('Contraseña', { exact: true }).fill('DemoPass123!');
    await page.getByRole('button', { name: /Ingresar al sistema/i }).click();
    await expect(page).toHaveURL(/\/tecnico/);

    // Bandeja móvil de técnico
    await expect(page.getByRole('heading', { name: 'Mis Órdenes' })).toBeVisible();
    await expect(page.getByText('OT-00501')).toBeVisible();

    // Entrar al detalle de OT-00501
    await page.getByRole('link', { name: /OT-00501/i }).click();
    await expect(page).toHaveURL(/\/tecnico\/ordenes\/501/);

    // Paso 1: Aceptar traslado y confirmar llegada
    await page.getByRole('button', { name: /Aceptar e Iniciar Traslado/i }).click();
    await expect(page.getByRole('button', { name: /Confirmar Llegada al Sitio/i })).toBeVisible();
    await page.getByRole('button', { name: /Confirmar Llegada al Sitio/i }).click();

    // Paso 2: Seguridad
    await expect(page.getByRole('heading', { name: 'Protocolo de Seguridad' })).toBeVisible();
    const cumpleButtons = page.getByRole('button', { name: 'Cumple', exact: true });
    await cumpleButtons.nth(0).click();
    await cumpleButtons.nth(1).click();
    await page.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 3: Checklist Técnico + verificar borrador local
    await expect(page.getByRole('heading', { name: 'Inspección Técnica' })).toBeVisible();
    await page.getByRole('button', { name: 'Marcar todos OK' }).click();
    const hasDraft = await page.evaluate(() => Boolean(localStorage.getItem('ot_progress_501')));
    expect(hasDraft).toBe(true);
    await page.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 4: Repuestos (seleccionar 1 unidad del kit)
    await expect(page.getByRole('heading', { name: 'Consumo de Repuestos' })).toBeVisible();
    await page.getByRole('button', { name: /Aumentar cantidad de Fusible NH 100A/i }).click();
    await page.getByRole('button', { name: /Guardar y continuar/i }).click();

    // Paso 5: Cierre con datos de receptor, firma en canvas y encuesta de satisfacción
    await expect(page.getByRole('heading', { name: 'Conformidad del Cliente' })).toBeVisible();
    await page.getByLabel(/Nombre completo del receptor/i).fill('Ing. Marcos Silva');
    await page.getByLabel(/DNI \/ Documento de identidad/i).fill('44112233');

    // Trazar firma real en el canvas
    const canvas = page.locator('canvas[aria-label="Área para firma digital del cliente"]');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + 40, box!.y + 60);
    await page.mouse.down();
    await page.mouse.move(box!.x + 180, box!.y + 90, { steps: 10 });
    await page.mouse.move(box!.x + 280, box!.y + 50, { steps: 10 });
    await page.mouse.up();

    // Seleccionar calificación 5/5
    await page.getByRole('button', { name: 'Calificar con 5 de 5' }).click();
    await page.getByRole('button', { name: 'Finalizar y Cerrar Orden' }).click();

    await expect(page).toHaveURL(/\/tecnico$/);
    expect(mockState.cierreEnviado).toBe(true);
    expect(mockState.encuestaEnviada).toBe(true);
  });
});
