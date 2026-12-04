import { test, expect } from '@playwright/test';

test.describe('Seguridad, Autenticación y Rutas Protegidas', () => {
  test('la pantalla de login tiene diseño corporativo, accesibilidad y toggle de contraseña', async ({ page }) => {
    await page.goto('/login');

    await expect(page.getByRole('heading', { name: 'OrderTrack' })).toBeVisible();
    await expect(page.getByText('Gestión corporativa de Órdenes de Trabajo')).toBeVisible();

    const emailInput = page.getByLabel('Correo corporativo');
    const passInput = page.getByLabel('Contraseña', { exact: true });
    await expect(emailInput).toBeVisible();
    await expect(passInput).toHaveAttribute('type', 'password');

    // Toggle password visibility
    await page.getByRole('button', { name: /Mostrar contraseña/i }).click();
    await expect(passInput).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: /Ocultar contraseña/i }).click();
    await expect(passInput).toHaveAttribute('type', 'password');

    // Link to recovery page
    await page.getByRole('link', { name: /Olvidó su contraseña/i }).click();
    await expect(page).toHaveURL(/\/recuperar/);
  });

  test('muestra banner accesible role=alert cuando la sesión expiró', async ({ page }) => {
    await page.goto('/login?expired=true');
    const alert = page.getByRole('alert').filter({ hasText: /sesión ha expirado/i });
    await expect(alert).toBeVisible();
  });

  for (const protectedPath of ['/dashboard', '/ordenes', '/tecnico', '/clientes', '/equipos']) {
    test(`redirige a /login si accede sin sesión a ${protectedPath}`, async ({ page }) => {
      await page.goto(protectedPath);
      await expect(page).toHaveURL(/\/login/);
    });
  }

  test('rechaza llamadas directas sin sesión a API Routes con HTTP 401', async ({ request }) => {
    const res = await request.get('/api/ordenes');
    expect(res.status()).toBe(401);
  });
});
