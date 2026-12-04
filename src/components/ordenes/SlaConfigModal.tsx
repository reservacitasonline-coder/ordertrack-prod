'use client';

import React, { useState, useEffect } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { DEFAULT_SLA_CONFIG } from '@/lib/constants';
import type { SlaConfig } from '@/types';

interface SlaConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  empresaId: number;
  initialHorasPostCierre: number;
  initialSlaConfig: SlaConfig;
  onSaved: (horasPostCierre: number, slaConfig: SlaConfig) => void;
}

export const SlaConfigModal: React.FC<SlaConfigModalProps> = ({
  isOpen,
  onClose,
  empresaId,
  initialHorasPostCierre,
  initialSlaConfig,
  onSaved,
}) => {
  const toast = useToast();
  const [horasPostCierre, setHorasPostCierre] = useState<number>(initialHorasPostCierre);
  const [sla, setSla] = useState<SlaConfig>(initialSlaConfig || DEFAULT_SLA_CONFIG);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    Promise.resolve().then(() => {
      setHorasPostCierre(initialHorasPostCierre);
      setSla(initialSlaConfig || DEFAULT_SLA_CONFIG);
      setError(null);
    });
  }, [isOpen, initialHorasPostCierre, initialSlaConfig]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const clampedHoras = Math.min(720, Math.max(0, Math.round(Number(horasPostCierre) || 0)));
    const cleanSla: SlaConfig = {
      critica: Math.min(720, Math.max(1, Math.round(Number(sla.critica) || 4))),
      alta: Math.min(720, Math.max(1, Math.round(Number(sla.alta) || 12))),
      media: Math.min(720, Math.max(1, Math.round(Number(sla.media) || 24))),
      baja: Math.min(720, Math.max(1, Math.round(Number(sla.baja) || 72))),
    };

    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/empresas/${empresaId}/config`, {
        method: 'PUT',
        body: JSON.stringify({
          horas_edicion_post_cierre: clampedHoras,
          sla_config: cleanSla,
        }),
      });
      onSaved(clampedHoras, cleanSla);
      toast.success('Políticas operativas y SLA guardados.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la configuración.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Políticas de SLA y Cierre Operativo"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancelar
          </Button>
          <Button type="submit" form="sla-config-form" isLoading={saving}>
            Guardar políticas
          </Button>
        </>
      }
    >
      <form id="sla-config-form" onSubmit={handleSubmit} className="flex flex-col gap-6">
        {error && (
          <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700 font-medium">
            {error}
          </div>
        )}

        {/* SLA por prioridad */}
        <section className="flex flex-col gap-3">
          <div>
            <h4 className="text-xs font-semibold text-zinc-900">
              Tiempos objetivo de SLA por prioridad (horas)
            </h4>
            <p className="text-xs text-zinc-500 mt-1">
              Se aplican por defecto a todas las órdenes. Si un cliente tiene un SLA comprometido en su contrato, ese valor tiene prioridad. El reloj descuenta pausas y esperas de repuesto.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(
              [
                { key: 'critica', label: 'Crítica', badge: 'text-red-700 bg-red-50 border-red-200' },
                { key: 'alta', label: 'Alta', badge: 'text-orange-700 bg-orange-50 border-orange-200' },
                { key: 'media', label: 'Media', badge: 'text-amber-700 bg-amber-50 border-amber-200' },
                { key: 'baja', label: 'Baja', badge: 'text-slate-600 bg-slate-50 border-slate-200' },
              ] as const
            ).map((item) => (
              <div key={item.key} className="p-3 rounded-xl border border-zinc-200/80 bg-zinc-50/50 flex flex-col gap-2">
                <span className={`self-start px-2 py-0.5 rounded-full text-[10px] font-semibold border ${item.badge}`}>
                  {item.label}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={720}
                    required
                    value={sla[item.key]}
                    onChange={(e) =>
                      setSla((prev) => ({ ...prev, [item.key]: Number(e.target.value) }))
                    }
                    className="w-full px-2.5 py-1.5 text-sm font-semibold tabular-nums text-zinc-900 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                    aria-label={`SLA prioridad ${item.label} en horas`}
                  />
                  <span className="text-xs text-zinc-500 font-medium">h</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Ventana de edición post-cierre */}
        <section className="flex flex-col gap-3 pt-4 border-t border-zinc-100">
          <div>
            <h4 className="text-xs font-semibold text-zinc-900">
              Ventana de edición post-cierre para técnicos
            </h4>
            <p className="text-xs text-zinc-500 mt-1">
              Tiempo máximo en horas después de completar una OT en el que el técnico puede reabrirla para corregir checklist o evidencias. Use 0 para bloquear ediciones tras el cierre.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                max={720}
                value={horasPostCierre}
                onChange={(e) => setHorasPostCierre(Number(e.target.value))}
                className="w-28 px-3 py-2 text-sm font-semibold tabular-nums text-zinc-900 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                aria-label="Horas de edición post-cierre"
              />
              <span className="text-xs text-zinc-600 font-medium">horas</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[0, 12, 24, 48, 72].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setHorasPostCierre(preset)}
                  className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    horasPostCierre === preset
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                  }`}
                >
                  {preset === 0 ? 'Bloquear' : `${preset}h`}
                </button>
              ))}
            </div>
          </div>
        </section>
      </form>
    </Modal>
  );
};
