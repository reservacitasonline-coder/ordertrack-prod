-- ============================================================
-- Configuración por empresa: tiempo límite para que el técnico
-- pueda editar una OT después de haber sido cerrada.
-- ============================================================

ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS horas_edicion_post_cierre INTEGER NOT NULL DEFAULT 24;

COMMENT ON COLUMN empresas.horas_edicion_post_cierre IS 'Horas posteriores al cierre durante las cuales el técnico asignado puede editar o reabrir la OT (0 = sin edición).';
