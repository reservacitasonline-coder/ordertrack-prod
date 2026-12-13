-- ============================================================
-- MIGRACIÓN: PLANTILLAS DE INFORME PDF
-- Permite subir plantillas PDF o imágenes de membrete/formato corporativo
-- por empresa para generar informes PDF de Órdenes de Trabajo.
-- ============================================================

CREATE TABLE IF NOT EXISTS plantillas_informe (
  id              SERIAL PRIMARY KEY,
  empresa_id      INTEGER      NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  titulo          VARCHAR(255) NOT NULL,
  descripcion     TEXT,
  nombre_archivo  VARCHAR(255) NOT NULL,
  ruta            TEXT         NOT NULL,
  tipo_mime       VARCHAR(100) NOT NULL,
  tamano_bytes    INTEGER      NOT NULL DEFAULT 0,
  margen_superior INTEGER      NOT NULL DEFAULT 110,
  margen_inferior INTEGER      NOT NULL DEFAULT 60,
  es_default      BOOLEAN      NOT NULL DEFAULT FALSE,
  subido_por      INTEGER      REFERENCES usuarios(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_plantillas_informe_empresa_id ON plantillas_informe(empresa_id);

ALTER TABLE plantillas_informe ENABLE ROW LEVEL SECURITY;
