import { createServiceClient, errorResponse } from '../../_lib/supabase-server'
import { leerEmpresaConfig } from '../../_lib/empresa-config'
import { getCurrentUser, requireAuth, requireRoles } from '@/lib/server-auth'
import { evaluarSlaOT, type SlaEventoMinimo } from '@/lib/sla'
import type { ContratoCliente, SlaConfig } from '@/types'

interface OtResumen {
  id: number
  empresa_id: number
  cliente_id: number
  estado: string | null
  prioridad: string | null
  fecha_recepcion: string | null
  created_at: string | null
  fecha_salida: string | null
  fecha_llegada: string | null
  fecha_inicio_real: string | null
  fecha_cierre: string | null
  plantilla_id: number | null
  tecnico_asignado: { id: number; nombre: string } | { id: number; nombre: string }[] | null
}

async function cargarContratosClientes(
  supabase: ReturnType<typeof createServiceClient>,
  clienteIds: number[]
): Promise<Map<number, ContratoCliente>> {
  const mapa = new Map<number, ContratoCliente>()
  if (clienteIds.length === 0) return mapa

  // 1. Intentar leer columna `contrato` de Postgres si existe
  try {
    const { data, error } = await supabase
      .from('clientes')
      .select('id, contrato')
      .in('id', clienteIds)
    if (!error && data) {
      for (const row of data as { id: number; contrato?: ContratoCliente | null }[]) {
        if (row.contrato && typeof row.contrato === 'object') {
          mapa.set(row.id, row.contrato)
        }
      }
    }
  } catch {
    // Columna opcional aún no migrada
  }

  // 2. Fallback a Storage `contratos/{id}/metadata.json` para clientes sin contrato en BD
  const faltantes = clienteIds.filter((cid) => !mapa.has(cid)).slice(0, 60)
  await Promise.all(
    faltantes.map(async (cid) => {
      try {
        const { data } = await supabase.storage.from('contratos').download(`${cid}/metadata.json`)
        if (!data) return
        const parsed = JSON.parse(await data.text()) as ContratoCliente
        if (parsed && typeof parsed === 'object') {
          mapa.set(cid, parsed)
        }
      } catch {
        // Sin contrato cargado
      }
    })
  )

  return mapa
}

export async function GET() {
  const user = await getCurrentUser()
  const authErr = requireAuth(user)
  if (authErr) return authErr
  const rolesErr = requireRoles(user!, ['superadmin', 'admin', 'operador'])
  if (rolesErr) return rolesErr

  const supabase = createServiceClient()
  if (user!.rol !== 'superadmin' && !user!.empresa_id) {
    return errorResponse('Usuario sin empresa asignada', 403)
  }

  // Paginar para evitar tope de 1000 filas de Supabase
  const PAGE = 1000
  const ots: OtResumen[] = []
  for (let from = 0; ; from += PAGE) {
    let query = supabase
      .from('ordenes_trabajo')
      .select(
        'id, empresa_id, cliente_id, estado, prioridad, fecha_recepcion, created_at, fecha_salida, fecha_llegada, fecha_inicio_real, fecha_cierre, plantilla_id, tecnico_asignado:usuarios!tecnico_asignado_id(id, nombre)'
      )
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)

    if (user!.rol !== 'superadmin') {
      query = query.eq('empresa_id', user!.empresa_id)
    }

    const { data: page, error } = await query
    if (error) return errorResponse(error.message)
    ots.push(...((page ?? []) as unknown as OtResumen[]))
    if (!page || page.length < PAGE) break
  }

  // Cargar configuración SLA de la(s) empresa(s) y contratos de clientes
  const slaPorEmpresa = new Map<number, SlaConfig>()
  const empresaIds = Array.from(new Set(ots.map((o) => o.empresa_id).filter(Boolean)))
  await Promise.all(
    empresaIds.map(async (empId) => {
      const cfg = await leerEmpresaConfig(supabase, empId)
      if (cfg?.sla_config) slaPorEmpresa.set(empId, cfg.sla_config)
    })
  )

  const clienteIds = Array.from(new Set(ots.map((o) => o.cliente_id).filter(Boolean)))
  const contratosMap = await cargarContratosClientes(supabase, clienteIds)

  // Cargar eventos de pausa/espera de repuesto para descontar tiempo pausado en SLA real
  const eventosPorOt = new Map<number, SlaEventoMinimo[]>()
  const otIds = ots.map((o) => o.id)
  if (otIds.length > 0 && otIds.length <= 2000) {
    const CHUNK = 500
    for (let i = 0; i < otIds.length; i += CHUNK) {
      const slice = otIds.slice(i, i + CHUNK)
      const { data: evs } = await supabase
        .from('ot_eventos')
        .select('ot_id, estado_anterior, estado_nuevo, created_at')
        .in('ot_id', slice)
        .order('created_at', { ascending: true })
      for (const ev of (evs ?? []) as {
        ot_id: number
        estado_anterior: string | null
        estado_nuevo: string
        created_at: string
      }[]) {
        const list = eventosPorOt.get(ev.ot_id) ?? []
        list.push(ev)
        eventosPorOt.set(ev.ot_id, list)
      }
    }
  }

  const estados = [
    'RECIBIDA', 'EN_REVISION', 'APROBADA', 'PROGRAMADA', 'EN_EJECUCION',
    'PAUSADA', 'ESPERANDO_REPUESTO', 'PRECIERRE', 'COMPLETADA', 'CERRADA', 'ANULADA', 'RECHAZADA',
  ]
  const prioridades = ['baja', 'media', 'alta', 'critica']

  const por_estado: Record<string, number> = Object.fromEntries(estados.map((e) => [e, 0]))
  const por_prioridad: Record<string, number> = Object.fromEntries(prioridades.map((p) => [p, 0]))

  let totalTrasladoMin = 0
  let countTraslado = 0
  let totalEjecucionMin = 0
  let countEjecucion = 0
  let countConChecklist = 0
  const rankingMap = new Map<string, number>()

  let slaCumplidas = 0
  let slaIncumplidas = 0
  let slaEnRiesgo = 0
  let slaVencidasActivas = 0
  let slaEvaluadasActivas = 0

  const now = new Date()

  for (const ot of ots) {
    if (ot.estado && por_estado[ot.estado] !== undefined) {
      por_estado[ot.estado] += 1
    }
    if (ot.prioridad && por_prioridad[ot.prioridad] !== undefined) {
      por_prioridad[ot.prioridad] += 1
    }
    if (ot.plantilla_id) {
      countConChecklist += 1
    }
    if (ot.fecha_salida && ot.fecha_llegada) {
      const diff = (new Date(ot.fecha_llegada).getTime() - new Date(ot.fecha_salida).getTime()) / 60000
      if (diff >= 0 && diff < 1440) {
        totalTrasladoMin += diff
        countTraslado += 1
      }
    }
    const inicio = ot.fecha_llegada || ot.fecha_inicio_real
    if (inicio && ot.fecha_cierre) {
      const diff = (new Date(ot.fecha_cierre).getTime() - new Date(inicio).getTime()) / 60000
      if (diff >= 0 && diff < 10080) {
        totalEjecucionMin += diff
        countEjecucion += 1
      }
    }
    if (ot.estado === 'COMPLETADA' || ot.estado === 'CERRADA') {
      const techObj = Array.isArray(ot.tecnico_asignado) ? ot.tecnico_asignado[0] : ot.tecnico_asignado
      const nombre = (techObj as { nombre?: string } | null)?.nombre
      if (nombre) {
        rankingMap.set(nombre, (rankingMap.get(nombre) ?? 0) + 1)
      }
    }

    // Evaluación SLA real
    if (ot.estado) {
      const evalSla = evaluarSlaOT(
        {
          estado: ot.estado,
          prioridad: ot.prioridad || 'media',
          fecha_recepcion: ot.fecha_recepcion,
          created_at: ot.created_at,
          fecha_cierre: ot.fecha_cierre,
          cliente: { contrato: contratosMap.get(ot.cliente_id) ?? null },
        },
        {
          empresaSla: slaPorEmpresa.get(ot.empresa_id),
          eventos: eventosPorOt.get(ot.id),
          now,
        }
      )
      if (evalSla) {
        if (evalSla.cumplido === true) {
          slaCumplidas += 1
        } else if (evalSla.cumplido === false) {
          slaIncumplidas += 1
        } else {
          slaEvaluadasActivas += 1
          if (evalSla.estado === 'critical') slaVencidasActivas += 1
          else if (evalSla.estado === 'warning') slaEnRiesgo += 1
        }
      }
    }
  }

  const totalOts = ots.length
  const ranking_tecnicos = Array.from(rankingMap.entries())
    .map(([nombre, completadas]) => ({ nombre, completadas }))
    .sort((a, b) => b.completadas - a.completadas)

  const evaluadasCerradas = slaCumplidas + slaIncumplidas
  const porcentajeCumplimiento =
    evaluadasCerradas > 0 ? Math.round((slaCumplidas / evaluadasCerradas) * 1000) / 10 : null

  return Response.json({
    ...por_estado,
    por_estado,
    por_prioridad,
    metricas: {
      tiempo_medio_traslado_minutos: countTraslado > 0 ? Math.round(totalTrasladoMin / countTraslado) : 0,
      tiempo_medio_ejecucion_minutos: countEjecucion > 0 ? Math.round(totalEjecucionMin / countEjecucion) : 0,
      porcentaje_ots_con_checklist: totalOts > 0 ? Math.round((countConChecklist / totalOts) * 100) : 0,
      ranking_tecnicos,
      sla: {
        porcentaje_cumplimiento: porcentajeCumplimiento,
        cumplidas: slaCumplidas,
        incumplidas: slaIncumplidas,
        en_riesgo: slaEnRiesgo,
        vencidas_activas: slaVencidasActivas,
        evaluadas_cerradas: evaluadasCerradas,
        evaluadas_activas: slaEvaluadasActivas,
      },
    },
  })
}
