-- Operaciones atómicas para transiciones y cierre de Órdenes de Trabajo.
-- Garantizan bloqueo de fila (FOR UPDATE) y consistencia entre ordenes_trabajo y ot_eventos.
-- Idempotente: segura de ejecutar varias veces.

CREATE OR REPLACE FUNCTION public.transicionar_ot(
  p_ot_id INTEGER,
  p_estado_nuevo ot_estado,
  p_usuario_id INTEGER,
  p_comentario TEXT DEFAULT NULL,
  p_origen ote_origen DEFAULT 'manual'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ot RECORD;
  v_fecha_cierre TIMESTAMPTZ;
BEGIN
  SELECT id, empresa_id, estado, fecha_cierre
    INTO v_ot
    FROM ordenes_trabajo
   WHERE id = p_ot_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OT_NO_ENCONTRADA';
  END IF;

  IF p_estado_nuevo IN ('ANULADA', 'RECHAZADA', 'PAUSADA')
     AND (p_comentario IS NULL OR LENGTH(TRIM(p_comentario)) = 0) THEN
    RAISE EXCEPTION 'MOTIVO_REQUERIDO';
  END IF;

  v_fecha_cierre := v_ot.fecha_cierre;
  IF p_estado_nuevo IN ('COMPLETADA', 'CERRADA') AND v_fecha_cierre IS NULL THEN
    v_fecha_cierre := NOW();
  ELSIF p_estado_nuevo = 'EN_EJECUCION' AND v_ot.estado IN ('COMPLETADA', 'CERRADA') THEN
    v_fecha_cierre := NULL;
  END IF;

  UPDATE ordenes_trabajo
     SET estado = p_estado_nuevo,
         fecha_cierre = v_fecha_cierre,
         updated_at = NOW()
   WHERE id = p_ot_id;

  INSERT INTO ot_eventos (ot_id, estado_anterior, estado_nuevo, usuario_id, comentario, origen)
  VALUES (
    p_ot_id,
    v_ot.estado,
    p_estado_nuevo,
    p_usuario_id,
    NULLIF(TRIM(COALESCE(p_comentario, '')), ''),
    p_origen
  );

  RETURN jsonb_build_object(
    'id', p_ot_id,
    'estado_anterior', v_ot.estado,
    'estado_nuevo', p_estado_nuevo,
    'fecha_cierre', v_fecha_cierre
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.cerrar_ot_tecnico(
  p_ot_id INTEGER,
  p_usuario_id INTEGER,
  p_firma_cliente VARCHAR(500),
  p_firma_nombre VARCHAR(200),
  p_firma_documento VARCHAR(50),
  p_firma_foto VARCHAR(500) DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ot RECORD;
  v_pendientes INTEGER;
  v_now TIMESTAMPTZ := NOW();
BEGIN
  SELECT id, empresa_id, estado, tecnico_asignado_id
    INTO v_ot
    FROM ordenes_trabajo
   WHERE id = p_ot_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'OT_NO_ENCONTRADA';
  END IF;

  IF v_ot.tecnico_asignado_id IS DISTINCT FROM p_usuario_id THEN
    RAISE EXCEPTION 'TECNICO_NO_ASIGNADO';
  END IF;

  IF v_ot.estado NOT IN ('EN_EJECUCION', 'PRECIERRE', 'PAUSADA') THEN
    RAISE EXCEPTION 'ESTADO_INVALIDO_CIERRE';
  END IF;

  SELECT COUNT(*)
    INTO v_pendientes
    FROM ot_repuestos_pendientes
   WHERE ot_id = p_ot_id
     AND estado IN ('SOLICITADO', 'EN_CAMINO');

  IF v_pendientes > 0 THEN
    RAISE EXCEPTION 'REPUESTOS_PENDIENTES';
  END IF;

  UPDATE ordenes_trabajo
     SET estado = 'COMPLETADA',
         fecha_cierre = v_now,
         firma_cliente = p_firma_cliente,
         firma_nombre_cliente = p_firma_nombre,
         firma_documento_cliente = p_firma_documento,
         firma_foto_evidencia = COALESCE(p_firma_foto, firma_foto_evidencia),
         updated_at = v_now
   WHERE id = p_ot_id;

  INSERT INTO ot_eventos (ot_id, estado_anterior, estado_nuevo, usuario_id, comentario, origen)
  VALUES (
    p_ot_id,
    v_ot.estado,
    'COMPLETADA',
    p_usuario_id,
    'Orden finalizada y firmada en campo por el técnico',
    'manual'
  );

  RETURN jsonb_build_object(
    'id', p_ot_id,
    'estado', 'COMPLETADA',
    'fecha_cierre', v_now
  );
END;
$$;

REVOKE ALL ON FUNCTION public.transicionar_ot(INTEGER, ot_estado, INTEGER, TEXT, ote_origen) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transicionar_ot(INTEGER, ot_estado, INTEGER, TEXT, ote_origen) TO service_role;

REVOKE ALL ON FUNCTION public.cerrar_ot_tecnico(INTEGER, INTEGER, VARCHAR, VARCHAR, VARCHAR, VARCHAR) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cerrar_ot_tecnico(INTEGER, INTEGER, VARCHAR, VARCHAR, VARCHAR, VARCHAR) TO service_role;
