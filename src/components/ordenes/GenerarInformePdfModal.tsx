'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { OrdenTrabajo, PlantillaInforme } from '@/types';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/ToastProvider';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';

interface GenerarInformePdfModalProps {
  isOpen: boolean;
  onClose: () => void;
  ot: OrdenTrabajo | null;
}

export const GenerarInformePdfModal: React.FC<GenerarInformePdfModalProps> = ({
  isOpen,
  onClose,
  ot,
}) => {
  const toast = useToast();
  const [plantillasInforme, setPlantillasInforme] = useState<PlantillaInforme[]>([]);
  const [loadingPlantillas, setLoadingPlantillas] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('standard');
  const [generatingPdf, setGeneratingPdf] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadPlantillas = async () => {
      setLoadingPlantillas(true);
      try {
        const list = await apiFetch<PlantillaInforme[]>('/plantillas/informes');
        if (!active) return;
        const rows = Array.isArray(list) ? list : [];
        setPlantillasInforme(rows);
        const def = rows.find((r) => r.es_default) ?? rows[0];
        setSelectedTemplateId(def ? String(def.id) : 'standard');
      } catch {
        if (active) {
          setPlantillasInforme([]);
          setSelectedTemplateId('standard');
        }
      } finally {
        if (active) setLoadingPlantillas(false);
      }
    };
    void loadPlantillas();
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!ot) return null;

  const handleGeneratePdf = async () => {
    setGeneratingPdf(true);
    try {
      const qs = `?plantilla_informe_id=${encodeURIComponent(selectedTemplateId)}`;
      const res = await fetch(`/api/ordenes/${ot.id}/informe-pdf${qs}`, {
        method: 'GET',
        credentials: 'same-origin',
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error((errData as { detail?: string }).detail || 'No se pudo generar el informe PDF.');
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      const safeCode = (ot.codigo_interno || `OT-${ot.id}`).replace(/[^a-zA-Z0-9_-]/g, '_');
      link.download = `Informe_${safeCode}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      toast.success('Informe PDF generado y descargado.');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo generar el informe PDF.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => !generatingPdf && onClose()}
      title={`Generar informe PDF · ${ot.codigo_interno}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={generatingPdf}>
            Cancelar
          </Button>
          <Button onClick={handleGeneratePdf} isLoading={generatingPdf}>
            Generar PDF
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-[#6B7472] leading-relaxed">
          Se generará el informe completo de esta orden (datos generales, checklists, protocolos de seguridad, repuestos, notas, evidencias fotográficas y firma de conformidad).
        </p>

        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12px] font-semibold text-[#121A19]">
              Plantilla de informe
            </label>
            <Link
              href="/plantillas"
              onClick={onClose}
              className="text-[12px] font-medium text-[#0D6A66] hover:underline"
            >
              Administrar plantillas
            </Link>
          </div>

          {loadingPlantillas ? (
            <p className="text-[12.5px] text-[#9AA19F] py-2">Cargando plantillas disponibles...</p>
          ) : (
            <div className="flex flex-col gap-2">
              {plantillasInforme.map((pl) => {
                const isSelected = selectedTemplateId === String(pl.id);
                const fmt =
                  pl.tipo_mime === 'application/pdf'
                    ? 'PDF'
                    : pl.tipo_mime === 'image/png'
                      ? 'PNG'
                      : 'JPG';
                return (
                  <label
                    key={pl.id}
                    className={`flex items-start gap-2.5 p-3 rounded-[10px] border cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#EEF6F4] border-[#0D6A66]'
                        : 'bg-white border-[#E9E6E0] hover:bg-[#FAF9F6]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="plantilla_informe"
                      value={String(pl.id)}
                      checked={isSelected}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      className="mt-0.5 accent-[#0D6A66]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[13.5px] font-medium text-[#121A19]">{pl.titulo}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#F1EFEA] text-[#3B4240] text-[10.5px] font-semibold">
                          {fmt}
                        </span>
                        {pl.es_default && (
                          <span className="px-1.5 py-0.5 rounded bg-[#E0EFEC] text-[#0B4F4C] text-[10.5px] font-medium">
                            Por defecto
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#6B7472] truncate mt-0.5">
                        {pl.descripcion || pl.nombre_archivo}
                      </p>
                    </div>
                  </label>
                );
              })}

              <label
                className={`flex items-start gap-2.5 p-3 rounded-[10px] border cursor-pointer transition-colors ${
                  selectedTemplateId === 'standard'
                    ? 'bg-[#EEF6F4] border-[#0D6A66]'
                    : 'bg-white border-[#E9E6E0] hover:bg-[#FAF9F6]'
                }`}
              >
                <input
                  type="radio"
                  name="plantilla_informe"
                  value="standard"
                  checked={selectedTemplateId === 'standard'}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="mt-0.5 accent-[#0D6A66]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13.5px] font-medium text-[#121A19]">
                      Plantilla estándar OrderTrack
                    </span>
                    {!plantillasInforme.some((p) => p.es_default) && (
                      <span className="px-1.5 py-0.5 rounded bg-[#E0EFEC] text-[#0B4F4C] text-[10.5px] font-medium">
                        Por defecto
                      </span>
                    )}
                  </div>
                  <p className="text-[12px] text-[#6B7472] mt-0.5">
                    Formato corporativo A4 listo para usar sin necesidad de subir archivo.
                  </p>
                </div>
              </label>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
};
