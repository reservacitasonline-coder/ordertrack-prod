import { test, expect } from '@playwright/test';
import { installDeterministicApiMocks } from './helpers/fixtures';

test.describe('Flujos UI/UX Multi-Rol (Determinista sin mutar BD)', () => {
  test('Admin: control de OTs con bandeja por estados, Sitio y Contacto separados, panel de control y reapertura', async ({
    page,
  }) => {
    await installDeterministicApiMocks(page, 'admin');

    // Login real a través de /login (cookies SSR validadas por middleware.ts)
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill('admin@empresa-demo.pe');
    await page.getByLabel('Contraseña', { exact: true }).fill('DemoPass123!');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/ordenes/);

    // 1. Bandeja con chips principales + menú de 3 líneas para el resto de estados
    await expect(page.getByRole('heading', { name: 'Bandeja' })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Todas \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Recibida \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Programada \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^En Ejecución \(/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Esperando Repuesto \(/ })).toBeVisible();

    // Abrir menú de 3 líneas para ver el resto de estados
    await page.getByRole('button', { name: 'Más estados' }).click();
    await expect(page.getByRole('menuitem', { name: /Cerrada/ })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Anulada/ })).toBeVisible();
    await page.keyboard.press('Escape');

    // 2. Documento abierto: Sitio y Contacto separados + detalles de OT-00501
    await expect(page.getByText('OT-00501').first()).toBeVisible();
    await expect(page.getByText('Sitio', { exact: true })).toBeVisible();
    await expect(page.getByText('Contacto', { exact: true })).toBeVisible();
    await expect(page.getByText('+51 999 111 222')).toBeVisible();
    await expect(page.getByText('mantenimiento@mineraandina.pe')).toBeVisible();

    // 3. Panel derecho: estado y validaciones
    await expect(page.getByText('Estado', { exact: true })).toBeVisible();
    await expect(page.getByText('Validaciones')).toBeVisible();

    // 4. Deep link /ordenes/502 redirige a /ordenes?ot=502 y muestra Cerrar orden (OT completada)
    await page.goto('/ordenes/502');
    await expect(page).toHaveURL(/\/ordenes\?ot=502/);
    await expect(page.getByText('Calibración grupo electrógeno 150kVA').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cerrar orden' })).toBeVisible();

    // 5. Clientes mínimo accesible desde navegación
    await page.goto('/clientes');
    await expect(page.getByRole('heading', { name: 'Clientes' })).toBeVisible();
    await expect(page.getByText('Minera Andina S.A.')).toBeVisible();
  });

  test('Técnico: flujo vertical simplificado (Traslado → Llegada → Validaciones → Firma y Cierre)', async ({
    page,
  }) => {
    const mockState = await installDeterministicApiMocks(page, 'tecnico');

    // Login como técnico
    await page.goto('/login');
    await page.getByLabel('Correo electrónico').fill('tecnico@empresa-demo.pe');
    await page.getByLabel('Contraseña', { exact: true }).fill('DemoPass123!');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await expect(page).toHaveURL(/\/tecnico/);

    // Bandeja móvil de técnico + barra PWA con botón Forzar sincronización
    await expect(page.getByText('Mis órdenes asignadas')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Forzar sincronización' })).toBeVisible();
    await expect(page.getByText(/OT-00501/)).toBeVisible();

    // Entrar al detalle de OT-00501
    await page.getByRole('link', { name: /OT-00501/i }).click();
    await expect(page).toHaveURL(/\/tecnico\/ordenes\/501/);

    // 1. Iniciar traslado y confirmar llegada
    await page.getByRole('button', { name: 'Iniciar traslado' }).click();
    await expect(page.getByRole('button', { name: 'Confirmar llegada al sitio' })).toBeVisible();
    await page.getByRole('button', { name: 'Confirmar llegada al sitio' }).click();
    await expect(page.getByText(/Llegada confirmada en sitio/i)).toBeVisible();

    // 2. Marcar validaciones obligatorias (si existen en la OT)
    const checkboxes = page.locator('input[type="checkbox"]');
    const count = await checkboxes.count();
    for (let i = 0; i < count; i++) {
      await checkboxes.nth(i).check();
    }

    // 3. Conformidad y cierre con firma en canvas
    await page.getByLabel(/Nombre de quien recibe/i).fill('Ing. Marcos Silva');
    await page.getByLabel(/Documento \(DNI\/CE\)/i).fill('44112233');

    const canvas = page.locator('canvas[aria-label="Área para firma digital del cliente"]');
    await canvas.scrollIntoViewIfNeeded();
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move(box!.x + 40, box!.y + 60);
    await page.mouse.down();
    await page.mouse.move(box!.x + 180, box!.y + 90, { steps: 10 });
    await page.mouse.move(box!.x + 280, box!.y + 50, { steps: 10 });
    await page.mouse.up();

    await page.getByRole('button', { name: 'Firmar y completar orden' }).click();
    await expect(page).toHaveURL(/\/tecnico$/);
    expect(mockState.cierreEnviado).toBe(true);
  });
});
