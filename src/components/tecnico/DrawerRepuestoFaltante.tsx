'use client';

import React, { useState, useMemo } from 'react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import type { CatalogoRepuesto, RepuestoFaltanteLocal } from './types';

interface DrawerRepuestoFaltanteProps {
  isOpen: boolean;
  onClose: () => void;
  catalogo: CatalogoRepuesto[];
  onAdd: (item: RepuestoFaltanteLocal) => void;
}

export const DrawerRepuestoFaltante: React.FC<DrawerRepuestoFaltanteProps> = ({
  isOpen,
  onClose,
  catalogo,
  onAdd,
}) => {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [nombreManual, setNombreManual] = useState('');
  const [cantidad, setCantidad] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return catalogo.slice(0, 20);
    return catalogo
      .filter((c) => c.nombre.toLowerCase().includes(q) || c.codigo.toLowerCase().includes(q))
      .slice(0, 20);
  }, [catalogo, search]);

  const handleConfirm = () => {
    const qty = Math.max(1, Number(cantidad) || 1);
    if (selectedId) {
      const found = catalogo.find((c) => c.id === selectedId);
      if (found) {
        onAdd({ material_id: found.id, nombre: found.nombre, cantidad: qty });
      }
    } else if (nombreManual.trim()) {
      onAdd({ material_id: null, nombre: nombreManual.trim(), cantidad: qty });
    } else {
      return;
    }
    setSearch('');
    setSelectedId(null);
    setNombreManual('');
    setCantidad(1);
    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Solicitar Repuesto Faltante"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            size="sm"
            disabled={!selectedId && !nombreManual.trim()}
            onClick={handleConfirm}
          >
            Agregar a solicitud
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar en catálogo por nombre o código..."
          className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
        />

        {filtered.length > 0 && (
          <div className="max-h-44 overflow-y-auto border border-zinc-200 rounded-xl divide-y divide-zinc-100">
            {filtered.map((item) => {
              const isSelected = selectedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(isSelected ? null : item.id);
                    if (!isSelected) setNombreManual('');
                  }}
                  className={`w-full text-left px-3 py-2.5 text-xs flex items-center justify-between transition-colors cursor-pointer ${
                    isSelected ? 'bg-teal-50 text-teal-900 font-semibold' : 'hover:bg-zinc-50 text-zinc-700'
                  }`}
                >
                  <span className="truncate">{item.nombre}</span>
                  <span className="font-mono text-[10px] text-zinc-400 ml-2 shrink-0">{item.codigo}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-1.5 pt-2 border-t border-zinc-100">
          <label className="text-xs font-semibold text-zinc-600">
            O ingrese un repuesto fuera de catálogo
          </label>
          <input
            type="text"
            value={nombreManual}
            onChange={(e) => {
              setNombreManual(e.target.value);
              if (e.target.value.trim()) setSelectedId(null);
            }}
            placeholder="Ej. Contactor trifásico 32A 220V"
            className="w-full px-3 py-2 text-xs border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex items-center justify-between gap-3">
          <label className="text-xs font-semibold text-zinc-600">Cantidad requerida</label>
          <input
            type="number"
            min={1}
            max={999}
            value={cantidad}
            onChange={(e) => setCantidad(Math.max(1, Number(e.target.value) || 1))}
            className="w-24 px-3 py-1.5 text-xs font-semibold tabular-nums border border-zinc-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>
    </Modal>
  );
};
