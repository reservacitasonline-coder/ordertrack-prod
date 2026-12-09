'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuth } from '../../layout';

interface InventarioItem {
  id: number;
  material_id: number;
  tecnico_id: number;
  cantidad: number;
  cantidad_minima: number;
  material: {
    id: number;
    nombre: string;
    codigo: string;
    unidad_medida: string;
  };
}

interface Material {
  id: number;
  nombre: string;
  codigo: string;
}

interface Tecnico {
  id: number;
  nombre: string;
}

export default function InventarioTransferirPage() {
  const { user } = useAuth();
  const toast = useToast();

  const [inventario, setInventario] = useState<InventarioItem[]>([]);
  const [materiales, setMateriales] = useState<Material[]>([]);
  const [busquedaMaterial, setBusquedaMaterial] = useState('');
  const [tecnicos, setTecnicos] = useState<Tecnico[]>([]);
  const [selectedTecnicoId, setSelectedTecnicoId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Transfer Form State
  const [selectedMaterialId, setSelectedMaterialId] = useState('');
  const [transferQty, setTransferQty] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const materialesFiltrados = useMemo(() => {
    const q = busquedaMaterial.trim().toLowerCase();
    if (!q) return materiales;
    return materiales.filter(
      (m) => m.nombre.toLowerCase().includes(q) || m.codigo.toLowerCase().includes(q)
    );
  }, [materiales, busquedaMaterial]);

  const isAdmin = user?.rol === 'admin' || user?.rol === 'superadmin' || user?.rol === 'operador';

  // Configuración de la empresa: ¿el técnico puede cargar su propio kit?
  const [autotransferencia, setAutotransferencia] = useState(true);
  const [guardandoConfig, setGuardandoConfig] = useState(false);
  const puedeConfigurar = user?.rol === 'admin' && Boolean(user?.empresa_id);
  const tecnicoBloqueado = user?.rol === 'tecnico' && !autotransferencia;

  useEffect(() => {
    if (!user?.empresa_id) return;
    apiFetch<{ tecnico_autotransferencia: boolean }>(`/empresas/${user.empresa_id}/config`)
      .then((cfg) => setAutotransferencia(cfg.tecnico_autotransferencia !== false))
      .catch((err) => console.error('No se pudo leer la configuración de la empresa:', err));
  }, [user?.empresa_id]);

  const handleToggleAutotransferencia = async () => {
    if (!user?.empresa_id || guardandoConfig) return;
    const nuevo = !autotransferencia;
    setGuardandoConfig(true);
    setFormError(null);
    try {
      const cfg = await apiFetch<{ tecnico_autotransferencia: boolean }>(`/empresas/${user.empresa_id}/config`, {
        method: 'PUT',
        body: JSON.stringify({ tecnico_autotransferencia: nuevo }),
      });
      setAutotransferencia(cfg.tecnico_autotransferencia !== false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la configuración');
    } finally {
      setGuardandoConfig(false);
    }
  };

  const fetchInventoryAndMaterials = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const techId = user.rol === 'tecnico' ? user.id : (selectedTecnicoId ? Number(selectedTecnicoId) : null);

      const requests: Promise<unknown>[] = [apiFetch<Material[]>('/repuestos')];
      if (isAdmin) requests.push(apiFetch<Tecnico[]>('/usuarios/tecnicos'));
      if (techId) requests.push(apiFetch<InventarioItem[]>(`/inventario/tecnico/${techId}`));

      const results = await Promise.all(requests);
      const materialsData = results[0] as Material[];
      if (isAdmin) setTecnicos((results[1] as Tecnico[]) ?? []);
      const inventoryData = techId ? (results[isAdmin ? 2 : 1] as InventarioItem[]) : [];

      setInventario(inventoryData ?? []);
      setMateriales(materialsData ?? []);
      if (materialsData && materialsData.length > 0) {
        setSelectedMaterialId(String(materialsData[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar inventario y catálogo');
    } finally {
      setLoading(false);
    }
  }, [user, selectedTecnicoId, isAdmin]);

  useEffect(() => {
    Promise.resolve().then(() => {
      fetchInventoryAndMaterials();
    });
  }, [fetchInventoryAndMaterials]);

  const handleRegisterTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!selectedMaterialId || transferQty <= 0) {
      setFormError('Seleccione un repuesto y una cantidad válida mayor a 0');
      return;
    }

    const techId = user?.rol === 'tecnico' ? user.id : Number(selectedTecnicoId);
    if (!techId) {
      setFormError('Debe seleccionar un técnico para asignar la carga');
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch('/inventario/transferir', {
        method: 'POST',
        body: JSON.stringify({
          tecnico_id: techId,
          material_id: Number(selectedMaterialId),
          cantidad: Number(transferQty),
        }),
      });

      const mat = materiales.find((m) => m.id === Number(selectedMaterialId));
      toast.success(
        `Cargado +${Number(transferQty)} de ${mat ? `${mat.codigo} - ${mat.nombre}` : 'repuesto'} al kit vehicular.`
      );
      setTransferQty(1);
      setFormError(null);
      fetchInventoryAndMaterials();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error al procesar la carga de vehículo');
    } finally {
      setSubmitting(false);
    }
  };

  const roleBadgeLabel =
    user?.rol === 'operador'
      ? 'Coordinación'
      : isAdmin
        ? 'Administración'
        : 'Técnico de Campo';

  return (
    <div className="w-full max-w-5xl mx-auto flex flex-col gap-6 text-zinc-900 pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-zinc-200 gap-3">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700 bg-teal-50 px-2.5 py-0.5 rounded-full border border-teal-200/80 inline-block mb-1.5">
            {roleBadgeLabel}
          </span>
          <h1 className="text-xl font-bold tracking-tight text-zinc-950">
            {isAdmin ? 'Kit Vehicular por Técnico' : 'Mi Vehículo'}
          </h1>
          <p className="text-xs text-zinc-500 mt-0.5">
            Control y carga rápida de repuestos asignados en el móvil.
          </p>
        </div>

        {/* Configuración (solo admin de la empresa) */}
        {puedeConfigurar && (
          <div className="bg-white border border-zinc-200 rounded-xl px-4 py-3 shadow-2xs flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-900">Técnicos cargan su propio kit</p>
              <p className="text-[11px] text-zinc-500">
                {autotransferencia
                  ? 'Permitido sin aprobación.'
                  : 'Solo administración / coordinación carga stock.'}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autotransferencia}
              aria-label="Permitir que los técnicos carguen su propio kit"
              disabled={guardandoConfig}
              onClick={handleToggleAutotransferencia}
              className={`relative shrink-0 w-11 h-6 rounded-full transition-colors disabled:opacity-50 cursor-pointer ${
                autotransferencia ? 'bg-teal-600' : 'bg-zinc-300'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${
                  autotransferencia ? 'translate-x-5' : ''
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="p-3.5 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {tecnicoBloqueado && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs font-semibold text-amber-800">
          Su empresa no permite cargar repuestos por cuenta propia. Solicite la carga a coordinación o administración.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna izquierda: selector de técnico + formulario de carga */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          {/* Selector de técnico (solo admin/operador) */}
          {isAdmin && (
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-2">
              <label className="block text-xs font-semibold text-zinc-700">Técnico</label>
              <select
                value={selectedTecnicoId}
                onChange={(e) => setSelectedTecnicoId(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600 cursor-pointer"
              >
                <option value="">Seleccionar técnico...</option>
                {tecnicos.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
              </select>
            </div>
          )}

          {/* 1. Tarjeta Formulario de Carga/Transferencia */}
          {!tecnicoBloqueado && (
            <div className="bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3">
              <h2 className="text-sm font-semibold text-zinc-900">
                Cargar Repuesto al Vehículo
              </h2>

              <form onSubmit={handleRegisterTransfer} className="space-y-3">
                {formError && (
                  <div role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-semibold text-red-700">
                    {formError}
                  </div>
                )}

                {materiales.length > 6 && (
                  <div>
                    <label className="block text-xs font-semibold text-zinc-600 mb-1">
                      Filtrar catálogo
                    </label>
                    <input
                      type="search"
                      value={busquedaMaterial}
                      onChange={(e) => {
                        const q = e.target.value;
                        setBusquedaMaterial(q);
                        const match = materiales.find(
                          (m) =>
                            m.nombre.toLowerCase().includes(q.trim().toLowerCase()) ||
                            m.codigo.toLowerCase().includes(q.trim().toLowerCase())
                        );
                        if (match) setSelectedMaterialId(String(match.id));
                      }}
                      placeholder="Buscar por código o nombre..."
                      className="w-full h-10 px-3 bg-zinc-50 border border-zinc-200 rounded-xl text-xs text-zinc-900 focus:bg-white focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-zinc-600 mb-1">
                    Seleccionar Repuesto / Material
                  </label>
                  <select
                    value={selectedMaterialId}
                    onChange={(e) => setSelectedMaterialId(e.target.value)}
                    className="w-full h-10 px-3 bg-white border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                  >
                    {materialesFiltrados.map((mat) => (
                      <option key={mat.id} value={mat.id}>
                        {mat.codigo} - {mat.nombre}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-600 mb-1">
                    Cantidad a Cargar
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    value={transferQty}
                    onChange={(e) => setTransferQty(Number(e.target.value))}
                    className="w-full h-10 px-3 bg-white border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-900 focus:outline-none focus:border-teal-600 focus:ring-1 focus:ring-teal-600"
                  />
                </div>

                <div className="flex gap-3 w-full pt-1">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 h-11 bg-teal-600 hover:bg-teal-700 text-white font-semibold text-xs rounded-xl shadow-xs active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {submitting ? 'Procesando...' : 'Confirmar Carga'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* Columna derecha: Stock actual en el vehículo */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2.5">
            <h2 className="text-sm font-semibold text-zinc-900">
              Stock en el Vehículo
            </h2>
            <span className="text-[11px] font-semibold text-zinc-600 bg-zinc-100 px-2.5 py-0.5 rounded-full tabular-nums">
              {inventario.length} repuesto{inventario.length !== 1 ? 's' : ''}
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-10 text-xs text-zinc-400 gap-2">
              <svg className="animate-spin h-4 w-4 text-teal-600" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
              <span>Cargando inventario del vehículo...</span>
            </div>
          ) : isAdmin && !selectedTecnicoId ? (
            <p className="text-xs text-zinc-500 py-10 text-center">
              Seleccione un técnico para visualizar y gestionar su stock vehicular.
            </p>
          ) : inventario.length === 0 ? (
            <p className="text-xs text-zinc-400 py-10 text-center italic">
              No hay repuestos asignados en este vehículo actualmente.
            </p>
          ) : (
            <div className="space-y-2">
              {inventario.map((item) => {
                const isLow = item.cantidad <= item.cantidad_minima;
                return (
                  <div
                    key={item.id}
                    className="p-3 bg-zinc-50 border border-zinc-200 rounded-xl flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-zinc-900 truncate">
                        {item.material?.nombre || 'Repuesto de Campo'}
                      </p>
                      <p className="text-[11px] font-mono text-zinc-500 truncate mt-0.5">
                        {item.material?.codigo || 'COD-000'} · Unidad: {item.material?.unidad_medida || 'unidades'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isLow && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                          Stock bajo
                        </span>
                      )}
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border tabular-nums ${
                        isLow
                          ? 'bg-red-50 text-red-700 border-red-200'
                          : 'bg-teal-50 text-teal-700 border-teal-200'
                      }`}>
                        {item.cantidad} {item.material?.unidad_medida || 'unid'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
