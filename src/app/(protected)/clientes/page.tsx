'use client';

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../layout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { Cliente } from '@/types';

export default function ClientesPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busqueda, setBusqueda] = useState('');

  // Create / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Cliente | null>(null);
  const [nombre, setNombre] = useState('');
  const [ruc, setRuc] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [activo, setActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadClientes = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Cliente[]>('/clientes');
      setClientes(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los clientes.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.rol === 'tecnico') {
      router.replace('/tecnico');
      return;
    }
    Promise.resolve().then(() => loadClientes());
  }, [user, router, loadClientes]);

  const openCreate = () => {
    setEditing(null);
    setNombre('');
    setRuc('');
    setEmail('');
    setTelefono('');
    setActivo(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (c: Cliente) => {
    setEditing(c);
    setNombre(c.nombre);
    setRuc(c.ruc || '');
    setEmail(c.email || '');
    setTelefono(c.telefono || '');
    setActivo(c.activo !== false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!nombre.trim() || !ruc.trim()) {
      setFormError('Nombre y RUC son obligatorios.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/clientes/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            nombre: nombre.trim(),
            ruc: ruc.trim(),
            email: email.trim() || null,
            telefono: telefono.trim() || null,
            activo,
          }),
        });
        toast.success('Cliente actualizado.');
      } else {
        await apiFetch('/clientes', {
          method: 'POST',
          body: JSON.stringify({
            nombre: nombre.trim(),
            ruc: ruc.trim(),
            email: email.trim() || undefined,
            telefono: telefono.trim() || undefined,
            activo: true,
          }),
        });
        toast.success('Cliente registrado.');
      }
      setModalOpen(false);
      await loadClientes();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error al guardar cliente.');
    } finally {
      setSaving(false);
    }
  };

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    if (!q) return clientes;
    return clientes.filter(
      (c) =>
        c.nombre.toLowerCase().includes(q) ||
        (c.ruc || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q)
    );
  }, [clientes, busqueda]);

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-4xl mx-auto px-6 py-7 flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <h1 className="text-[20px] font-semibold text-[#121A19]">Clientes</h1>
            <p className="text-[13px] text-[#6B7472] mt-0.5">
              Directorio mínimo de clientes para asignar órdenes de trabajo.
            </p>
          </div>
          <Button onClick={openCreate}>+ Nuevo cliente</Button>
        </header>

        <input
          type="search"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
          placeholder="Buscar por nombre, RUC o correo..."
          className="w-full max-w-sm px-3 py-2 text-[13.5px] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66]"
        />

        {loading ? (
          <div className="py-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} retry={loadClientes} />
        ) : filtrados.length === 0 ? (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-10 text-center">
            <p className="text-[14px] font-medium text-[#121A19]">Sin clientes registrados</p>
            <p className="text-[13px] text-[#9AA19F] mt-1">Crea tu primer cliente para emitir órdenes.</p>
          </div>
        ) : (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] overflow-hidden shadow-card-soft">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E9E6E0] bg-[#FAF9F6] text-[12px] text-[#6B7472]">
                  <th className="py-3 px-4 font-medium">Cliente</th>
                  <th className="py-3 px-4 font-medium">RUC</th>
                  <th className="py-3 px-4 font-medium hidden sm:table-cell">Contacto</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E6E0]">
                {filtrados.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FAF9F6]/60 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#121A19]">{c.nombre}</td>
                    <td className="py-3 px-4 text-[#6B7472] tabular-nums">{c.ruc || '—'}</td>
                    <td className="py-3 px-4 text-[#6B7472] hidden sm:table-cell">
                      {c.telefono || c.email || '—'}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px]">
                        <span className={`w-2 h-2 rounded-full ${c.activo !== false ? 'bg-[#0D6A66]' : 'bg-[#9AA19F]'}`} />
                        {c.activo !== false ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(c)}
                        className="text-[12.5px] font-medium text-[#0D6A66] hover:text-[#0B4F4C] cursor-pointer"
                      >
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Editar cliente' : 'Nuevo cliente'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={() => handleSave()} isLoading={saving}>
              {editing ? 'Guardar cambios' : 'Crear cliente'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleSave} className="flex flex-col gap-4">
          {formError && (
            <div role="alert" className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B3412F] font-medium">
              {formError}
            </div>
          )}
          <Input label="Nombre / Razón social *" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          <Input label="RUC *" value={ruc} onChange={(e) => setRuc(e.target.value)} required />
          <Input label="Correo" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <Input label="Teléfono" value={telefono} onChange={(e) => setTelefono(e.target.value)} />
          {editing && (
            <label className="flex items-center gap-2 text-[13px] text-[#121A19] cursor-pointer">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="accent-[#0D6A66]"
              />
              Cliente activo
            </label>
          )}
        </form>
      </Modal>
    </div>
  );
}
