'use client';

import React, { useRef, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { urlDeArchivo } from '@/lib/files';
import type { OTNota } from '@/types';

interface StepCierreProps {
  firmaNombre: string;
  firmaDocumento: string;
  firmaFoto: string;
  firmaDataUrl: string | null;
  firmaSaved: boolean;
  encuestaPuntuacion: number;
  encuestaComentario: string;
  notas: OTNota[];
  missingChecklist: boolean;
  missingSafety: boolean;
  uploadingFoto: boolean;
  submitting: boolean;
  onChangeNombre: (v: string) => void;
  onChangeDocumento: (v: string) => void;
  onUploadFotoEvidencia: (file: File) => void;
  onSignatureChange: (dataUrl: string | null, saved: boolean) => void;
  onChangeEncuestaPuntuacion: (n: number) => void;
  onChangeEncuestaComentario: (s: string) => void;
  onOpenNotas: () => void;
  onPrecierre: () => void;
  onFinalizar: () => void;
}

export const StepCierre: React.FC<StepCierreProps> = ({
  firmaNombre,
  firmaDocumento,
  firmaFoto,
  firmaDataUrl,
  firmaSaved,
  encuestaPuntuacion,
  encuestaComentario,
  notas,
  missingChecklist,
  missingSafety,
  uploadingFoto,
  submitting,
  onChangeNombre,
  onChangeDocumento,
  onUploadFotoEvidencia,
  onSignatureChange,
  onChangeEncuestaPuntuacion,
  onChangeEncuestaComentario,
  onOpenNotas,
  onPrecierre,
  onFinalizar,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);

  // Redraw saved signature onto canvas when mounting or restoring draft
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (firmaDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = firmaDataUrl;
    }
  }, [firmaDataUrl]);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setIsDrawing(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handlePointerUp = () => {
    if (!isDrawing) return;
    setIsDrawing(false);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    onSignatureChange(url, true);
  };

  const handleClearSignature = () => {
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
    }
    onSignatureChange(null, false);
  };

  const canFinish =
    !missingChecklist &&
    !missingSafety &&
    Boolean(firmaNombre.trim()) &&
    Boolean(firmaDocumento.trim()) &&
    firmaSaved &&
    Boolean(firmaDataUrl);

  return (
    <div className="flex flex-col gap-4">
      {(missingSafety || missingChecklist) && (
        <div role="alert" className="p-3.5 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900">
          <p className="font-semibold">Requisitos pendientes antes del cierre:</p>
          <ul className="list-disc pl-4 mt-1 space-y-0.5">
            {missingSafety && <li>Complete todos los ítems obligatorios del Paso 2 (Seguridad).</li>}
            {missingChecklist && <li>Complete todos los ítems obligatorios del Paso 3 (Checklist).</li>}
          </ul>
        </div>
      )}

      {/* Receiver Data */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-zinc-950">Conformidad del Cliente</h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              Registre los datos y firma digital de quien recibe el trabajo en sitio.
            </p>
          </div>
          <Button variant="secondary" size="sm" onClick={onOpenNotas}>
            Bitácora ({notas.length})
          </Button>
        </div>

        <Input
          label="Nombre completo del receptor *"
          placeholder="Ej. Carlos Mendoza"
          value={firmaNombre}
          onChange={(e) => onChangeNombre(e.target.value)}
          required
        />

        <Input
          label="DNI / Documento de identidad *"
          placeholder="Ej. 45891230"
          inputMode="numeric"
          value={firmaDocumento}
          onChange={(e) => onChangeDocumento(e.target.value)}
          required
        />

        {/* Evidencia Fotográfica Final */}
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-zinc-600">Foto evidencia final (opcional)</span>
          <label className="flex items-center justify-center gap-2 p-3 border border-dashed border-zinc-300 rounded-xl bg-zinc-50/70 hover:border-teal-500 cursor-pointer text-xs font-medium text-zinc-600">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              disabled={uploadingFoto}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onUploadFotoEvidencia(file);
                e.target.value = '';
              }}
            />
            {firmaFoto ? (
              <div className="flex items-center gap-3 w-full">
                <img
                  src={urlDeArchivo(firmaFoto)}
                  alt="Evidencia final"
                  className="h-14 w-14 object-cover rounded-lg border border-zinc-200 shrink-0"
                />
                <span className="text-teal-700 font-semibold">
                  {uploadingFoto ? 'Subiendo...' : 'Evidencia cargada · Tocar para cambiar'}
                </span>
              </div>
            ) : (
              <span>{uploadingFoto ? 'Subiendo imagen...' : 'Capturar o adjuntar foto final'}</span>
            )}
          </label>
        </div>

        {/* Signature Canvas */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-zinc-600">Firma digital del cliente *</label>
            <button
              type="button"
              onClick={handleClearSignature}
              className="text-xs font-semibold text-zinc-500 hover:text-red-600 cursor-pointer"
            >
              Limpiar firma
            </button>
          </div>
          <div className="border-2 border-dashed border-zinc-300 rounded-xl bg-zinc-50 overflow-hidden touch-none">
            <canvas
              ref={canvasRef}
              width={560}
              height={200}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={handlePointerUp}
              aria-label="Área para firma digital del cliente"
              className="w-full h-40 block cursor-crosshair bg-white"
            />
          </div>
          <span className="text-[11px] text-zinc-400">
            {firmaSaved ? 'Firma capturada correctamente.' : 'Trace la firma con el dedo o puntero dentro del recuadro.'}
          </span>
        </div>
      </div>

      {/* Client Satisfaction Survey */}
      <div className="bg-white border border-zinc-200 rounded-2xl p-4 flex flex-col gap-3">
        <div>
          <h3 className="text-xs font-semibold text-zinc-900">Encuesta de satisfacción del cliente (opcional)</h3>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Solicite al receptor calificar la calidad del servicio de 1 a 5.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {[1, 2, 3, 4, 5].map((star) => {
            const active = star <= encuestaPuntuacion;
            return (
              <button
                key={star}
                type="button"
                onClick={() => onChangeEncuestaPuntuacion(star)}
                aria-label={`Calificar con ${star} de 5`}
                className={`flex-1 h-10 rounded-xl border text-xs font-bold transition-colors cursor-pointer ${
                  active
                    ? 'bg-amber-50 border-amber-400 text-amber-800'
                    : 'bg-zinc-50 border-zinc-200 text-zinc-500 hover:bg-zinc-100'
                }`}
              >
                {star}
              </button>
            );
          })}
        </div>

        {encuestaPuntuacion > 0 && (
          <textarea
            rows={2}
            value={encuestaComentario}
            onChange={(e) => onChangeEncuestaComentario(e.target.value)}
            placeholder="Comentario del cliente sobre el servicio (opcional)..."
            className="w-full px-3 py-2 text-xs text-zinc-800 bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500 focus:bg-white"
          />
        )}
      </div>

      {/* Action Buttons */}
      <div className="flex flex-col gap-2">
        <Button
          size="lg"
          disabled={!canFinish || submitting}
          isLoading={submitting}
          onClick={onFinalizar}
          className="w-full h-12 text-sm font-semibold"
        >
          Finalizar y Cerrar Orden
        </Button>
        <Button
          variant="secondary"
          size="md"
          disabled={submitting}
          onClick={onPrecierre}
          className="w-full"
        >
          Guardar en Precierre (sin firma aún)
        </Button>
      </div>
    </div>
  );
};
