import type { Page } from '@playwright/test';

export type MockRole = 'admin' | 'operador' | 'tecnico';

export interface MockState {
  role: MockRole;
  createdOtCount: number;
  savedSlaConfig: { critica: number; alta: number; media: number; baja: number };
  horasPostCierre: number;
  otEstado: string;
  fechaSalida: string | null;
  fechaLlegada: string | null;
  encuestaEnviada: boolean;
  cierreEnviado: boolean;
  reaperturaEnviada: boolean;
}

export async function installDeterministicApiMocks(page: Page, role: MockRole): Promise<MockState> {
  const now = new Date();
  const todayIso = now.toISOString().substring(0, 10);
  const twoHoursAgo = new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString();
  const tenHoursAgo = new Date(now.getTime() - 10 * 60 * 60 * 1000).toISOString();

  const state: MockState = {
    role,
    createdOtCount: 0,
    savedSlaConfig: { critica: 4, alta: 12, media: 24, baja: 72 },
    horasPostCierre: 24,
    otEstado: role === 'tecnico' ? 'PROGRAMADA' : 'EN_EJECUCION',
    fechaSalida: null,
    fechaLlegada: null,
    encuestaEnviada: false,
    cierreEnviado: false,
    reaperturaEnviada: false,
  };

  const mockUser = {
    id: role === 'tecnico' ? 902 : 901,
    supabase_uid: 'mock-uid',
    email: `${role}@empresa-demo.pe`,
    nombre: role === 'tecnico' ? 'Luis Quispe (Técnico)' : role === 'operador' ? 'Ana Torres (Operador)' : 'Carlos Pérez (Admin)',
    rol: role,
    empresa_id: 3,
    activo: true,
    created_at: tenHoursAgo,
  };

  const clientes = [
    {
      id: 101,
      empresa_id: 3,
      nombre: 'Minera Andina S.A.',
      ruc: '20551234567',
      email: 'mantenimiento@mineraandina.pe',
      telefono: '+51 999 111 222',
      activo: true,
      created_at: tenHoursAgo,
      contrato: {
        codigo_contrato: 'CTR-2026-001',
        sla_horas_comprometido: 6,
        estado_contrato: 'vigente',
        tarifa_mensual: 8500,
        moneda: 'PEN',
      },
    },
    {
      id: 102,
      empresa_id: 3,
      nombre: 'Planta Industrial Sur',
      ruc: '20609876543',
      email: 'ops@plantasur.pe',
      telefono: '+51 988 333 444',
      activo: true,
      created_at: tenHoursAgo,
      contrato: null,
    },
  ];

  const tecnicos = [
    { id: 902, nombre: 'Luis Quispe (Técnico)', email: 'tecnico@empresa-demo.pe', empresa_id: 3 },
    { id: 903, nombre: 'Jorge Ramos', email: 'jramos@empresa-demo.pe', empresa_id: 3 },
  ];

  const ordenes = [
    {
      id: 501,
      empresa_id: 3,
      codigo_interno: 'OT-00501',
      codigo_externo: 'EXT-901',
      cliente: clientes[0],
      canal: 'manual',
      titulo: 'Mantenimiento preventivo tablero media tensión',
      descripcion: 'Inspección termográfica y ajuste de bornes en subestación principal.',
      prioridad: 'critica',
      prioridad_origen: null,
      estado: state.otEstado,
      tecnico_asignado: { id: 902, empresa_id: 3, nombre: 'Luis Quispe (Técnico)', email: 'tecnico@empresa-demo.pe', rol: 'tecnico' },
      fecha_recepcion: tenHoursAgo,
      fecha_programada: `${todayIso}T09:00:00Z`,
      fecha_inicio_real: twoHoursAgo,
      fecha_cierre: null,
      fecha_salida: state.fechaSalida,
      fecha_llegada: state.fechaLlegada,
      latitud_salida: null,
      longitud_salida: null,
      latitud_llegada: null,
      longitud_llegada: null,
      firma_cliente: null,
      monto: 1450,
      plantilla_id: 201,
      plantilla: { id: 201, titulo: 'Preventivo Eléctrico', tiempo_estimado_minutos: 90 },
      plantillas: [{ id: 201, titulo: 'Preventivo Eléctrico', tiempo_estimado_minutos: 90 }],
      plantillas_seguridad: [{ id: 301, titulo: '5 Reglas de Oro Eléctricas', categoria: 'ELECTRICO', es_default: true }],
      created_at: tenHoursAgo,
      updated_at: twoHoursAgo,
    },
    {
      id: 502,
      empresa_id: 3,
      codigo_interno: 'OT-00502',
      codigo_externo: null,
      cliente: clientes[1],
      canal: 'manual',
      titulo: 'Calibración grupo electrógeno 150kVA',
      descripcion: 'Prueba de transferencia automática.',
      prioridad: 'alta',
      prioridad_origen: null,
      estado: 'COMPLETADA',
      tecnico_asignado: { id: 902, empresa_id: 3, nombre: 'Luis Quispe (Técnico)', email: 'tecnico@empresa-demo.pe', rol: 'tecnico' },
      fecha_recepcion: tenHoursAgo,
      fecha_programada: `${todayIso}T14:00:00Z`,
      fecha_inicio_real: tenHoursAgo,
      fecha_cierre: twoHoursAgo,
      fecha_salida: tenHoursAgo,
      fecha_llegada: tenHoursAgo,
      latitud_salida: -12.0464,
      longitud_salida: -77.0428,
      latitud_llegada: -12.05,
      longitud_llegada: -77.04,
      firma_cliente: 'firmas/502/demo.png',
      firma_nombre_cliente: 'Roberto Díaz',
      firma_documento_cliente: '41234567',
      monto: 2100,
      plantilla_id: 201,
      plantilla: { id: 201, titulo: 'Preventivo Eléctrico', tiempo_estimado_minutos: 90 },
      plantillas: [{ id: 201, titulo: 'Preventivo Eléctrico', tiempo_estimado_minutos: 90 }],
      plantillas_seguridad: [],
      created_at: tenHoursAgo,
      updated_at: twoHoursAgo,
    },
  ];

  let isAuthenticated = false;

  const makeJwt = (sub: string, email: string) => {
    const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const nowSec = Math.floor(Date.now() / 1000);
    return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      aud: 'authenticated',
      exp: nowSec + 3600,
      iat: nowSec,
      sub,
      email,
      role: 'authenticated',
    })}.e2e_local_signature`;
  };

  // Intercept browser-side Supabase Auth calls so deterministic tests work offline & in CI
  await page.route('**/auth/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const method = req.method();
    const json = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

    if (url.pathname.endsWith('/token') && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      const email = String(body.email || `${role}@empresa-demo.pe`).toLowerCase();
      const sub = role === 'tecnico' ? '00000000-0000-0000-0000-000000000902' : '00000000-0000-0000-0000-000000000901';
      const access_token = makeJwt(sub, email);
      const userObj = {
        id: sub,
        aud: 'authenticated',
        role: 'authenticated',
        email,
        app_metadata: { provider: 'email', providers: ['email'] },
        user_metadata: { email },
      };

      // Also seed the sb-127-auth-token cookie expected by middleware.ts when SUPABASE_SERVER_URL=http://127.0.0.1:54399
      const sessionJson = JSON.stringify({
        access_token,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'e2e-refresh-token',
        user: userObj,
      });
      const encoded = `base64-${Buffer.from(sessionJson).toString('base64url')}`;
      isAuthenticated = true;
      await page.context().addCookies([
        {
          name: 'sb-127-auth-token',
          value: encoded,
          url: 'http://127.0.0.1:3100',
          sameSite: 'Lax',
        },
      ]);

      return json({
        access_token,
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'e2e-refresh-token',
        user: userObj,
      });
    }

    if (url.pathname.endsWith('/logout')) {
      return route.fulfill({ status: 204 });
    }

    return json({ id: '00000000-0000-0000-0000-000000000901', email: `${role}@empresa-demo.pe` });
  });

  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname;
    const method = req.method();

    const json = (data: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });

    if (path === '/api/auth/me') {
      if (!isAuthenticated) return json({ error: 'No autenticado' }, 401);
      return json(mockUser);
    }

    if (path === '/api/empresas/3') {
      return json({ id: 3, nombre: 'Empresa Demo S.A.C.', ruc: '20100000003', activo: true, created_at: tenHoursAgo });
    }

    if (path === '/api/empresas/3/config') {
      if (method === 'PUT' || method === 'PATCH') {
        const body = JSON.parse(req.postData() || '{}');
        if (body.sla_config) state.savedSlaConfig = body.sla_config;
        if (typeof body.horas_edicion_post_cierre === 'number') state.horasPostCierre = body.horas_edicion_post_cierre;
      }
      return json({
        tecnico_autotransferencia: true,
        horas_edicion_post_cierre: state.horasPostCierre,
        sla_config: state.savedSlaConfig,
        migracion_pendiente: false,
      });
    }

    if (path === '/api/dashboard/conteos') {
      return json({
        por_estado: {
          RECIBIDA: 0,
          EN_REVISION: 0,
          APROBADA: 0,
          PROGRAMADA: 0,
          EN_EJECUCION: 1,
          PAUSADA: 0,
          ESPERANDO_REPUESTO: 0,
          PRECIERRE: 0,
          COMPLETADA: 1,
          CERRADA: 0,
          ANULADA: 0,
          RECHAZADA: 0,
        },
        por_prioridad: { baja: 0, media: 0, alta: 1, critica: 1 },
        metricas: {
          tiempo_medio_traslado_minutos: 22,
          tiempo_medio_ejecucion_minutos: 75,
          porcentaje_ots_con_checklist: 100,
          ranking_tecnicos: [{ nombre: 'Luis Quispe (Técnico)', completadas: 1 }],
          sla: {
            porcentaje_cumplimiento: 100,
            cumplidas: 1,
            incumplidas: 0,
            en_riesgo: 0,
            vencidas_activas: 1,
            evaluadas_cerradas: 1,
            evaluadas_activas: 1,
          },
        },
      });
    }

    if (path === '/api/ordenes' && method === 'GET') return json(ordenes);
    if (path === '/api/ordenes' && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.createdOtCount += 1;
      const newOt = {
        ...ordenes[0],
        id: 500 + ordenes.length + 1,
        codigo_interno: `OT-0050${ordenes.length + 1}`,
        titulo: body.titulo || 'OT Nueva',
        estado: body.estado || 'RECIBIDA',
        prioridad: body.prioridad || 'media',
        fecha_programada: body.fecha_programada || null,
      };
      ordenes.unshift(newOt);
      return json(newOt, 201);
    }

    if (path === '/api/tecnico/ordenes' && method === 'GET') {
      return json(ordenes.map((o) => (o.id === 501 ? { ...o, estado: state.otEstado, fecha_salida: state.fechaSalida, fecha_llegada: state.fechaLlegada } : o)));
    }

    const otMatch = path.match(/^\/api\/ordenes\/(\d+)$/);
    if (otMatch && method === 'GET') {
      const id = Number(otMatch[1]);
      const found = ordenes.find((o) => o.id === id) || ordenes[0];
      if (found.id === 501) {
        return json({ ...found, estado: state.otEstado, fecha_salida: state.fechaSalida, fecha_llegada: state.fechaLlegada });
      }
      return json(found);
    }

    if (path.match(/^\/api\/ordenes\/\d+\/eventos$/)) {
      return json([
        { id: 1, ot_id: 501, estado_anterior: null, estado_nuevo: 'RECIBIDA', usuario: mockUser, comentario: 'Orden creada', origen: 'manual', created_at: tenHoursAgo },
      ]);
    }
    if (path.match(/^\/api\/ordenes\/\d+\/notas$/)) {
      if (method === 'POST') {
        const body = JSON.parse(req.postData() || '{}');
        return json({ id: Date.now(), ot_id: 501, contenido: body.contenido, es_interna: false, created_at: now.toISOString(), usuario: mockUser }, 201);
      }
      return json([]);
    }
    if (path.match(/^\/api\/ordenes\/\d+\/(adjuntos|checklist-respuestas|repuestos-usados|seguridad-respuestas|encuestas|repuestos-pendientes)$/)) {
      return json([]);
    }
    if (path.match(/^\/api\/ordenes\/\d+\/reabrir$/) && method === 'POST') {
      state.reaperturaEnviada = true;
      return json({ ...ordenes[1], id: 599, codigo_interno: 'OT-00502-R1', estado: 'RECIBIDA', titulo: '[GARANTÍA] Calibración grupo electrógeno 150kVA' }, 201);
    }
    if (path.match(/^\/api\/ordenes\/\d+\/transicion$/) && method === 'POST') {
      const body = JSON.parse(req.postData() || '{}');
      state.otEstado = body.estado_nuevo;
      return json({ ...ordenes[0], estado: state.otEstado });
    }

    // Technician field endpoints
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/salida$/) && method === 'POST') {
      state.fechaSalida = new Date().toISOString();
      state.otEstado = 'EN_EJECUCION';
      return json({ ok: true });
    }
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/llegada$/) && method === 'POST') {
      state.fechaLlegada = new Date().toISOString();
      state.otEstado = 'EN_EJECUCION';
      return json({ ok: true });
    }
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/seguridad$/)) {
      if (method === 'POST') return json([{ seguridad_item_id: 701, cumple: true }]);
      return json([
        { id: 701, pregunta: 'Verificación de ausencia de tensión', requerido: true, es_critico: true, plantilla_titulo: '5 Reglas de Oro' },
        { id: 702, pregunta: 'Uso de EPP dieléctrico completo', requerido: true, es_critico: false, plantilla_titulo: '5 Reglas de Oro' },
      ]);
    }
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/(checklist|repuestos|progreso)$/)) {
      if (method === 'GET' && path.endsWith('/progreso')) return json({ progreso: null });
      return json({ ok: true });
    }
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/cerrar$/) && method === 'POST') {
      state.cierreEnviado = true;
      state.otEstado = 'COMPLETADA';
      return json({ ...ordenes[0], estado: 'COMPLETADA', fecha_cierre: new Date().toISOString() });
    }
    if (path.match(/^\/api\/tecnico\/ordenes\/\d+\/encuesta$/) && method === 'POST') {
      state.encuestaEnviada = true;
      return json({ id: 1, ot_id: 501, puntuacion: 5, calificacion: 5, comentario: 'Excelente' }, 201);
    }

    if (path === '/api/clientes') return json(clientes);
    if (path === '/api/usuarios/tecnicos') return json(tecnicos);
    if (path === '/api/plantillas') {
      return json([{ id: 201, titulo: 'Preventivo Eléctrico', tiempo_estimado_minutos: 90, items: [{ id: 801, orden: 1, pregunta: 'Medir tensión de fase', tipo_respuesta: 'SI_NO', requerido: true }] }]);
    }
    if (path === '/api/plantillas/201') {
      return json({
        id: 201,
        titulo: 'Preventivo Eléctrico',
        tiempo_estimado_minutos: 90,
        items: [
          { id: 801, orden: 1, pregunta: 'Medir tensión de fase', tipo_respuesta: 'SI_NO', requerido: true },
          { id: 802, orden: 2, pregunta: 'Ajuste de borneras principales', tipo_respuesta: 'SI_NO', requerido: true },
        ],
      });
    }
    if (path === '/api/plantillas/seguridad') {
      return json([{ id: 301, empresa_id: 3, titulo: '5 Reglas de Oro Eléctricas', descripcion: 'Protocolo eléctrico', categoria: 'ELECTRICO', es_default: true, items: [] }]);
    }
    if (path === '/api/repuestos') {
      return json([{ id: 401, empresa_id: 3, nombre: 'Fusible NH 100A', codigo: 'FUS-100', precio_unitario: 35, unidad_medida: 'unidades' }]);
    }
    if (path.startsWith('/api/inventario/tecnico/')) {
      return json([{ id: 1, tecnico_id: 902, material_id: 401, cantidad: 5, cantidad_minima: 1, material: { id: 401, nombre: 'Fusible NH 100A', codigo: 'FUS-100', unidad_medida: 'unidades' } }]);
    }
    if (path === '/api/equipos') {
      return json([{ id: 601, empresa_id: 3, cliente_id: 101, cliente: { id: 101, nombre: 'Minera Andina S.A.' }, tipo_id: 1, tipo: { id: 1, nombre: 'Subestación' }, nombre: 'Tablero MT-01', numero_serie: 'SN-100', estado_operativo: 'OPERATIVO', activo: true }]);
    }
    if (path === '/api/equipos/categorias') return json([{ id: 1, empresa_id: 3, nombre: 'Eléctricos', activo: true }]);
    if (path === '/api/equipos/tipos') return json([{ id: 1, empresa_id: 3, categoria_id: 1, nombre: 'Subestación', activo: true }]);

    return json([]);
  });

  return state;
}
