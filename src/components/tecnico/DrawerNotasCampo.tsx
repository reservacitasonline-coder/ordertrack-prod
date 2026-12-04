'use client';

import React, { useState } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { QUICK_REPLIES } from '@/lib/constants';
import type { OTNota } from '@/types';

interface DrawerNotasCampoProps {
  isOpen: boolean;
  onClose: () => void;
  notas: OTNota[];
  saving: boolean;
  onSaveNota: (contenido: string) => Promise<void>;
}

export const DrawerNotasCampo: React.FC<DrawerNotasCampoProps> = ({
  isOpen,
  onClose,
  notas,
  saving,
  onSaveNota,
}) => {
  const [texto, setTexto] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!texto.trim() || saving) return;
    await onSaveNota(texto.trim());
    setTexto('');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Bitácora y Detalles de Campo" size="lg">
      <div className="flex flex-col gap-4">
        <form onSubmit={handleSubmit} className="flex flex-col gap-2.5">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_REPLIES.flatMap((g) => g.replies).slice(0, 6).map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => setTexto((prev) => (prev ? `${prev}. ${chip}` : chip))}
                className="px-2 py-1 text-[11px] bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-full border border-zinc-200 transition-colors cursor-pointer"
              >
                {chip}
              </button>
            ))}
          </div>

          <textarea
            rows={3}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Registre hallazgos, mediciones u observaciones técnicas..."
            className="w-full px-3 py-2 text-xs text-zinc-800 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-teal-500"
            required
          />

          <div className="flex justify-end">
            <Button type="submit" size="sm" isLoading={saving} disabled={!texto.trim()}>
              Guardar en bitácora
            </Button>
          </div>
        </form>

        <div className="border-t border-zinc-100 pt-3 flex flex-col gap-2 max-h-64 overflow-y-auto">
          {notas.length === 0 ? (
            <p className="text-xs text-zinc-400 text-center py-4">Aún no hay registros en la bitácora.</p>
          ) : (
            notas.map((n) => (
              <div key={n.id} className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/70 text-xs">
                <div className="flex items-center justify-between text-[10px] text-zinc-500 mb-1">
                  <span className="font-semibold text-zinc-700">{n.usuario?.nombre || 'Equipo'}</span>
                  <span className="tabular-nums">{new Date(n.created_at).toLocaleString('es-PE')}</span>
                </div>
                <p className="text-zinc-800 whitespace-pre-wrap leading-relaxed">{n.contenido}</p>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
};
