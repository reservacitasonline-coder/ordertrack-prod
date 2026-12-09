'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useAuth } from '../layout';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { EmptyState } from '@/components/ui/EmptyState';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { apiFetch } from '@/lib/api';
import { RepuestoMaterial } from '@/types';

const UNIDADES_COMUNES = [
  { value: 'unidades', label: 'Unidades (unid)' },
  { value: 'piezas', label: 'Piezas (pza)' },
  { value: 'metros', label: 'Metros (m)' },
  { value: 'centímetros', label: 'Centímetros (cm)' },
  { value: 'pulgadas', label: 'Pulgadas (in)' },
  { value: 'litros', label: 'Litros (L)' },
  { value: 'galones', label: 'Galones (gal)' },
  { value: 'kilos', label: 'Kilogramos (kg)' },
  { value: 'gramos', label: 'Gramos (g)' },
  { value: 'paquetes', label: 'Paquetes (pqte)' },
  { value: 'cajas', label: 'Cajas (cja)' },
  { value: 'rollos', label: 'Rollos (rll)' },
  { value: 'juegos', label: 'Juegos / Sets (set)' },
  { value: 'pares', label: 'Pares (par)' },
  { value: 'metros lineales', label: 'Metros lineales (ml)' },
];

export default function RepuestosCatalogPage() {
  const { user } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const canManage = user?.rol === 'admin' || user?.rol === 'superadmin' || user?.rol === 'operador';
  const canViewFinancials = user?.rol !== 'operador' && user?.rol !== 'tecnico';
  const [repuestos, setRepuestos] = useState<RepuestoMaterial[]>([]);
  const [busqueda, setBusqueda] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Modal State
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Form Fields
  const [nombre, setNombre] = useState('');
  const [codigo, setCodigo] = useState('');
  const [precio, setPrecio] = useState('0.00');
  const [unidad, setUnidad] = useState('unidades');
  const [customUnitMode, setCustomUnitMode] = useState(false);

  const fetchRepuestos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<RepuestoMaterial[]>('/repuestos');
      setRepuestos(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar el catálogo de repuestos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchRepuestos();
    });
  }, [fetchRepuestos]);

  const handleOpenCreate = () => {
    setEditingId(null);
    setNombre('');
    setCodigo('');
    setPrecio('0.00');
    setUnidad('unidades');
    setCustomUnitMode(false);
    setIsOpen(true);
  };

  const handleOpenEdit = (rep: RepuestoMaterial) => {
    setEditingId(rep.id);
    setNombre(rep.nombre);
    setCodigo(rep.codigo);
    setPrecio(String(rep.precio_unitario));
    setUnidad(rep.unidad_medida);
    const isCommon = UNIDADES_COMUNES.some((u) => u.value.toLowerCase() === (rep.unidad_medida || '').toLowerCase());
    setCustomUnitMode(!isCommon);
    setIsOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !codigo.trim()) {
      toast.warning('Nombre y código son obligatorios.');
      return;
    }
    if (!unidad.trim()) {
      toast.warning('La unidad de medida es obligatoria.');
      return;
    }

    if (saving) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        nombre: nombre.trim(),
        codigo: codigo.trim(),
        unidad_medida: unidad.trim(),
      };

      if (canViewFinancials) {
        payload.precio_unitario = parseFloat(precio) || 0;
      } else if (!editingId) {
        payload.precio_unitario = 0;
      }

      if (editingId) {
        await apiFetch(`/repuestos/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload)
        });
        toast.success('Material actualizado correctamente.');
      } else {
        await apiFetch('/repuestos', {
          method: 'POST',
          body: JSON.stringify(payload)
        });
        toast.success('Material agregado al catálogo.');
      }

      setIsOpen(false);
      fetchRepuestos();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al guardar repuesto');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    const ok = await confirm({
      title: 'Eliminar repuesto del catálogo',
      description: 'Esta acción eliminará el material del catálogo de la empresa.',
      confirmLabel: 'Eliminar',
      variant: 'danger',
    });
    if (!ok) return;
    setLoading(true);
    try {
      await apiFetch(`/repuestos/${id}`, { method: 'DELETE' });
      toast.success('Repuesto eliminado.');
      fetchRepuestos();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al eliminar repuesto');
      setLoading(false);
    }
  };

  if (loading && repuestos.length === 0) {
    return (
      <div className="flex-1 flex flex-col justify-center items-center py-20">
        <Spinner size="lg" />
        <span className="text-xs text-zinc-500 font-medium mt-3">Cargando catálogo de repuestos...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Title */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-xl font-bold text-zinc-950">Catálogo de Repuestos y Materiales</h1>
          <p className="text-xs text-zinc-500 mt-1">
            Administre los materiales de inventario que los técnicos pueden consumir en el campo.
          </p>
        </div>
        {canManage && (
          <Button onClick={handleOpenCreate}>
            <svg className="w-4 h-4 mr-1.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            Agregar Material
          </Button>
        )}
      </div>

      {error && <ErrorMessage message={error} retry={fetchRepuestos} />}

      {/* Buscador rápido */}
      {repuestos.length > 0 && (
        <div className="flex items-center gap-3">
          <input
            type="search"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar repuesto por código o nombre..."
            className="w-full max-w-md h-10 px-3.5 text-xs text-zinc-900 bg-white border border-zinc-200 rounded-xl placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          {busqueda.trim() && (
            <span className="text-xs text-zinc-500 tabular-nums shrink-0">
              {repuestos.filter((r) =>
                r.nombre.toLowerCase().includes(busqueda.trim().toLowerCase()) ||
                r.codigo.toLowerCase().includes(busqueda.trim().toLowerCase())
              ).length} resultado(s)
            </span>
          )}
        </div>
      )}

      {/* List Card */}
      {repuestos.length === 0 ? (
        <EmptyState
          title="Catálogo Vacío"
          description="Aún no ha agregado materiales o repuestos. Haga clic en Agregar Material para configurar su catálogo."
        />
      ) : (
        <Card className="p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50 text-zinc-500 font-semibold uppercase tracking-wider text-[11px]">
                  <th className="py-3 px-5">Código</th>
                  <th className="py-3 px-5">Nombre</th>
                  {canViewFinancials && <th className="py-3 px-5">Precio Unitario (S/.)</th>}
                  <th className="py-3 px-5">Unidad</th>
                  {canManage && <th className="py-3 px-5 text-right">Acciones</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {repuestos
                  .filter((rep) => {
                    const q = busqueda.trim().toLowerCase();
                    if (!q) return true;
                    return rep.nombre.toLowerCase().includes(q) || rep.codigo.toLowerCase().includes(q);
                  })
                  .map((rep) => (
                  <tr key={rep.id} className="hover:bg-zinc-50/40 transition-colors">
                    <td className="py-3.5 px-5 font-mono font-bold text-zinc-700">{rep.codigo}</td>
                    <td className="py-3.5 px-5 text-zinc-950 font-semibold text-[13px]">{rep.nombre}</td>
                    {canViewFinancials && (
                      <td className="py-3.5 px-5 text-zinc-800 font-medium tabular-nums">
                        S/. {parseFloat(String(rep.precio_unitario)).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    )}
                    <td className="py-3.5 px-5 text-zinc-500 capitalize">{rep.unidad_medida}</td>
                    {canManage && (
                      <td className="py-3.5 px-5 text-right">
                        <div className="inline-flex gap-2">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(rep)}
                            className="text-xs text-teal-700 font-semibold border border-teal-200 hover:bg-teal-50 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(rep.id)}
                            className="text-xs text-red-700 font-semibold border border-red-200 hover:bg-red-50 px-3 py-1.5 rounded-lg transition-all cursor-pointer"
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Editor Modal */}
      {isOpen && (
        <Modal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          title={editingId ? 'Editar Repuesto / Material' : 'Agregar Nuevo Repuesto / Material'}
          footer={
            <>
              <Button variant="secondary" onClick={() => setIsOpen(false)} disabled={saving}>
                Cancelar
              </Button>
              <Button onClick={handleSave} isLoading={saving} disabled={saving}>
                {editingId ? 'Guardar Cambios' : 'Registrar Repuesto'}
              </Button>
            </>
          }
        >
          <form onSubmit={handleSave} className="flex flex-col gap-4">
            <Input
              label="Código del Repuesto"
              placeholder="Ej: DISCO-SSD-1TB"
              value={codigo}
              onChange={(e) => setCodigo(e.target.value)}
              required
            />
            <Input
              label="Nombre del Material"
              placeholder="Ej: Disco Estado Sólido 1TB"
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              required
            />
            {canViewFinancials ? (
              <div className="grid grid-cols-2 gap-4">
                <Input
                  label="Precio Unitario (S/.)"
                  type="number"
                  step="0.01"
                  value={precio}
                  onChange={(e) => setPrecio(e.target.value)}
                  required
                />
                <div className="flex flex-col gap-1.5 w-full">
                  <label className="text-xs font-semibold text-zinc-600">Unidad de Medida</label>
                  <select
                    value={customUnitMode ? '__otra__' : (UNIDADES_COMUNES.some((u) => u.value.toLowerCase() === unidad.toLowerCase()) ? unidad.toLowerCase() : '__otra__')}
                    onChange={(e) => {
                      if (e.target.value === '__otra__') {
                        setCustomUnitMode(true);
                        if (UNIDADES_COMUNES.some((u) => u.value.toLowerCase() === unidad.toLowerCase())) {
                          setUnidad('');
                        }
                      } else {
                        setCustomUnitMode(false);
                        setUnidad(e.target.value);
                      }
                    }}
                    className="w-full h-10 px-3 py-2 text-sm text-zinc-800 bg-white border border-zinc-200 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-teal-500 font-medium cursor-pointer"
                  >
                    {UNIDADES_COMUNES.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                    <option value="__otra__">Otra (personalizada)...</option>
                  </select>
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 w-full">
                <label className="text-xs font-semibold text-zinc-600">Unidad de Medida</label>
                <select
                  value={customUnitMode ? '__otra__' : (UNIDADES_COMUNES.some((u) => u.value.toLowerCase() === unidad.toLowerCase()) ? unidad.toLowerCase() : '__otra__')}
                  onChange={(e) => {
                    if (e.target.value === '__otra__') {
                      setCustomUnitMode(true);
                      if (UNIDADES_COMUNES.some((u) => u.value.toLowerCase() === unidad.toLowerCase())) {
                        setUnidad('');
                      }
                    } else {
                      setCustomUnitMode(false);
                      setUnidad(e.target.value);
                    }
                  }}
                  className="w-full h-10 px-3 py-2 text-sm text-zinc-800 bg-white border border-zinc-200 rounded-lg shadow-2xs focus:outline-none focus:ring-2 focus:ring-teal-500 font-medium cursor-pointer"
                >
                  {UNIDADES_COMUNES.map((u) => (
                    <option key={u.value} value={u.value}>
                      {u.label}
                    </option>
                  ))}
                  <option value="__otra__">Otra (personalizada)...</option>
                </select>
              </div>
            )}

            {customUnitMode && (
              <Input
                label="Especificar Unidad Personalizada"
                placeholder="Ej: bidón, tambor, kit, tubo"
                value={unidad}
                onChange={(e) => setUnidad(e.target.value)}
                required
                autoFocus
              />
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
