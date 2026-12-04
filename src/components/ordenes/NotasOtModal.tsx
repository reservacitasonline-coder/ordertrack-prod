'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { apiFetch } from '@/lib/api';
import { OTNota } from '@/types';
import { useAuth } from '@/app/(protected)/layout';

interface NotasOtModalProps {
  isOpen: boolean;
  onClose: () => void;
  otId: number;
  codigoInterno: string;
  titulo?: string;
  onSuccess?: () => void;
}

export const NotasOtModal: React.FC<NotasOtModalProps> = ({
  isOpen,
  onClose,
  otId,
  codigoInterno,
  titulo,
  onSuccess,
}) => {
  const { user } = useAuth();
  const [notas, setNotas] = useState<OTNota[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [nuevaNota, setNuevaNota] = useState<string>('');
  const [esInterna, setEsInterna] = useState<boolean>(false);
  const [guardando, setGuardando] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchNotas = useCallback(async () => {
    if (!otId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<OTNota[]>(`/ordenes/${otId}/notas`);
      setNotas(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar los detalles');
    } finally {
      setLoading(false);
    }
  }, [otId]);

  useEffect(() => {
    if (!isOpen) return;
    Promise.resolve().then(() => {
      fetchNotas();
      setNuevaNota('');
      setError(null);
    });
  }, [isOpen, fetchNotas]);

  const handleAgregarNota = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nuevaNota.trim() || guardando) return;

    setGuardando(true);
    setError(null);
    try {
      const created = await apiFetch<OTNota>(`/ordenes/${otId}/notas`, {
        method: 'POST',
        body: JSON.stringify({
          contenido: nuevaNota.trim(),
          es_interna: user?.rol === 'tecnico' ? false : esInterna,
        }),
      });

      setNotas((prev) => [created, ...prev]);
      setNuevaNota('');
      if (onSuccess) onSuccess();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el detalle');
    } finally {
      setGuardando(false);
    }
  };

  const aplicarPlantilla = (texto: string) => {
    setNuevaNota((prev) => (prev ? `${prev}\n${texto}: ` : `${texto}: `));
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Detalles y Bitácora de Trabajo: ${codigoInterno}`}
    >
      <div className="flex flex-col gap-4 max-h-[75vh]">
        {titulo && (
          <div className="text-xs text-zinc-600 bg-zinc-50 border border-zinc-200/80 p-2.5 rounded-xl flex items-center justify-between">
            <span className="font-semibold text-zinc-900 truncate">{titulo}</span>
            <span className="text-[11px] font-mono text-zinc-500 bg-white px-2 py-0.5 rounded border border-zinc-200 shrink-0 ml-2">
              {codigoInterno}
            </span>
          </div>
        )}

        {/* Formulario de registro de nota */}
        <form onSubmit={handleAgregarNota} className="flex flex-col gap-2.5">
          <label className="text-xs font-semibold text-zinc-700">
            Agregar Detalle Escrito u Observación:
          </label>

          {/* Plantillas rápidas para el coordinador */}
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] text-zinc-400 font-medium">Sugerencias:</span>
            {[
              'Instrucción para campo',
              'Incidencia detectada',
              'Diagnóstico previo',
              'Aprobación de cambio',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => aplicarPlantilla(chip)}
                className="text-[10px] font-medium px-2 py-0.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-full border border-zinc-200 transition-colors cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            placeholder="Escriba un detalle técnico, indicación para el técnico o apunte de supervisión..."
            className="w-full px-3 py-2 text-xs text-zinc-800 bg-white border border-zinc-200 rounded-xl focus:ring-1 focus:ring-teal-500 focus:outline-none placeholder-zinc-400"
            value={nuevaNota}
            onChange={(e) => setNuevaNota(e.target.value)}
            required
          />

          <div className="flex items-center justify-between gap-2 flex-wrap">
            {user?.rol !== 'tecnico' ? (
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={esInterna}
                  onChange={(e) => setEsInterna(e.target.checked)}
                  className="w-3.5 h-3.5 text-teal-600 rounded border-zinc-300 focus:ring-teal-500"
                />
                <span className="text-[11px] font-medium text-zinc-600">
                  Nota interna (Solo visible para coordinadores / supervisores)
                </span>
              </label>
            ) : (
              <span className="text-[11px] text-zinc-400">Visible para el coordinador y la empresa</span>
            )}

            <Button
              type="submit"
              size="sm"
              disabled={guardando || !nuevaNota.trim()}
              isLoading={guardando}
              className="ml-auto"
            >
              Registrar Detalle
            </Button>
          </div>

          {error && (
            <div className="p-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}
        </form>

        {/* Feed de notas */}
        <div className="flex flex-col gap-2 pt-2 border-t border-zinc-100 overflow-y-auto pr-1">
          <span className="text-xs font-semibold text-zinc-700">
            Historial de Notas y Bitácora ({notas.length}):
          </span>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-8">
              <Spinner size="md" />
              <span className="text-xs text-zinc-400 mt-2">Cargando bitácora...</span>
            </div>
          ) : notas.length === 0 ? (
            <div className="text-center py-6 text-zinc-400 text-xs italic bg-zinc-50 border border-dashed border-zinc-200 rounded-xl">
              No hay notas o detalles técnicos registrados en esta orden todavía.
            </div>
          ) : (
            notas.map((n) => {
              const isTech = n.usuario?.rol === 'tecnico';
              const isCoord = n.usuario?.rol === 'operador' || n.usuario?.rol === 'admin';

              return (
                <div
                  key={n.id}
                  className={`p-3 rounded-xl border text-xs leading-relaxed flex flex-col gap-1.5 ${
                    n.es_interna
                      ? 'bg-amber-50/60 border-amber-200/80'
                      : isTech
                      ? 'bg-emerald-50/50 border-emerald-200/80'
                      : 'bg-zinc-50 border-zinc-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-zinc-900">
                        {n.usuario?.nombre || 'Usuario'}
                      </span>
                      {isTech && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                          Técnico de campo
                        </span>
                      )}
                      {isCoord && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 border border-sky-300">
                          Coordinación
                        </span>
                      )}
                      {n.es_interna && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 uppercase">
                          Interna
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-zinc-400 font-normal">
                      {new Date(n.created_at).toLocaleString('es-ES', {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: true,
                      })}
                    </span>
                  </div>
                  <p className="text-zinc-800 whitespace-pre-wrap leading-relaxed font-normal">
                    {n.contenido}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </div>
    </Modal>
  );
};
