-- Configuración de SLA por prioridad a nivel de empresa y espejo de contrato en clientes.
-- Idempotente: segura de ejecutar varias veces.

ALTER TABLE empresas
  ADD COLUMN IF NOT EXISTS sla_config JSONB NOT NULL DEFAULT '{"critica": 4, "alta": 12, "media": 24, "baja": 72}'::jsonb;

ALTER TABLE clientes
  ADD COLUMN IF NOT EXISTS contrato JSONB;

COMMENT ON COLUMN empresas.sla_config IS
  'Horas objetivo de SLA por prioridad (critica, alta, media, baja). Override por clientes.contrato.sla_horas_comprometido.';

COMMENT ON COLUMN clientes.contrato IS
  'Espejo JSONB del contrato comercial del cliente (incluyendo sla_horas_comprometido) sincronizado con Storage.';
