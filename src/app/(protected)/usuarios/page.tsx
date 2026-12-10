'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../layout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { ROL_LABELS } from '@/lib/constants';
import { Usuario, Empresa, RolUsuario } from '@/types';

export default function UsuariosPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Usuario | null>(null);
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rol, setRol] = useState<RolUsuario>('tecnico');
  const [targetEmpresaId, setTargetEmpresaId] = useState('');
  const [activo, setActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [uData, eData] = await Promise.all([
        apiFetch<Usuario[]>('/usuarios'),
        user.rol === 'superadmin' ? apiFetch<Empresa[]>('/empresas') : Promise.resolve(null),
      ]);
      setUsuarios(Array.isArray(uData) ? uData : []);
      if (eData) setEmpresas(eData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar usuarios.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user && user.rol !== 'admin' && user.rol !== 'superadmin') {
      router.replace(user.rol === 'tecnico' ? '/tecnico' : '/ordenes');
      return;
    }
    Promise.resolve().then(() => loadData());
  }, [user, router, loadData]);

  const openCreate = () => {
    setEditing(null);
    setNombre('');
    setEmail('');
    setPassword('');
    setRol('tecnico');
    setTargetEmpresaId('');
    setActivo(true);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (u: Usuario) => {
    setEditing(u);
    setNombre(u.nombre);
    setEmail(u.email);
    setPassword('');
    setRol(u.rol);
    setTargetEmpresaId(u.empresa_id ? String(u.empresa_id) : '');
    setActivo(u.activo !== false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!nombre.trim() || !email.trim()) {
      setFormError('Nombre y correo son obligatorios.');
      return;
    }
    if (!editing && !password) {
      setFormError('La contraseña es obligatoria para un usuario nuevo.');
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const empresaIdVal =
        user?.rol === 'superadmin'
          ? rol === 'superadmin'
            ? null
            : targetEmpresaId
              ? Number(targetEmpresaId)
              : null
          : user?.empresa_id ?? null;

      if (editing) {
        const payload: Record<string, unknown> = {
          nombre: nombre.trim(),
          email: email.trim(),
          rol,
          activo,
          empresa_id: empresaIdVal,
        };
        if (password.trim()) payload.password = password;
        await apiFetch(`/usuarios/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        toast.success('Usuario actualizado.');
      } else {
        await apiFetch('/usuarios', {
          method: 'POST',
          body: JSON.stringify({
            nombre: nombre.trim(),
            email: email.trim(),
            password,
            rol,
            activo: true,
            empresa_id: empresaIdVal,
          }),
        });
        toast.success('Usuario creado.');
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error al guardar usuario.');
    } finally {
      setSaving(false);
    }
  };

  const rolOptions =
    user?.rol === 'superadmin'
      ? [
          { value: 'tecnico', label: 'Técnico de Campo' },
          { value: 'operador', label: 'Operador' },
          { value: 'admin', label: 'Administrador' },
          { value: 'superadmin', label: 'Superadmin' },
        ]
      : [
          { value: 'tecnico', label: 'Técnico de Campo' },
          { value: 'operador', label: 'Operador' },
          { value: 'admin', label: 'Administrador' },
        ];

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-4xl mx-auto px-6 py-7 flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <h1 className="text-[20px] font-semibold text-[#121A19]">Usuarios</h1>
            <p className="text-[13px] text-[#6B7472] mt-0.5">
              Cuentas de técnicos, operadores y administradores.
            </p>
          </div>
          <Button onClick={openCreate}>+ Nuevo usuario</Button>
        </header>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} retry={loadData} />
        ) : (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] overflow-hidden shadow-card-soft">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E9E6E0] bg-[#FAF9F6] text-[12px] text-[#6B7472]">
                  <th className="py-3 px-4 font-medium">Nombre</th>
                  <th className="py-3 px-4 font-medium hidden sm:table-cell">Correo</th>
                  <th className="py-3 px-4 font-medium">Rol</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E6E0]">
                {usuarios.map((u) => (
                  <tr key={u.id} className="hover:bg-[#FAF9F6]/60 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#121A19]">{u.nombre}</td>
                    <td className="py-3 px-4 text-[#6B7472] hidden sm:table-cell">{u.email}</td>
                    <td className="py-3 px-4">
                      <span className="px-2.5 py-0.5 rounded-[19px] bg-[#EEF6F4] text-[#0D6A66] text-[12px] font-medium">
                        {ROL_LABELS[u.rol]}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px]">
                        <span className={`w-2 h-2 rounded-full ${u.activo ? 'bg-[#0D6A66]' : 'bg-[#9AA19F]'}`} />
                        {u.activo ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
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
        title={editing ? 'Editar usuario' : 'Nuevo usuario'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={() => handleSave()} isLoading={saving}>
              {editing ? 'Guardar cambios' : 'Crear usuario'}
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
          <Input label="Nombre completo *" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          <Input label="Correo *" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Input
            label={editing ? 'Nueva contraseña (opcional)' : 'Contraseña *'}
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required={!editing}
          />
          <Select
            label="Rol *"
            options={rolOptions}
            value={rol}
            onChange={(e) => setRol(e.target.value as RolUsuario)}
          />
          {user?.rol === 'superadmin' && rol !== 'superadmin' && (
            <Select
              label="Empresa"
              placeholder="Seleccione una empresa..."
              options={empresas.map((emp) => ({ value: emp.id, label: emp.nombre }))}
              value={targetEmpresaId}
              onChange={(e) => setTargetEmpresaId(e.target.value)}
            />
          )}
          {editing && (
            <label className="flex items-center gap-2 text-[13px] text-[#121A19] cursor-pointer">
              <input
                type="checkbox"
                checked={activo}
                onChange={(e) => setActivo(e.target.checked)}
                className="accent-[#0D6A66]"
              />
              Usuario activo
            </label>
          )}
        </form>
      </Modal>
    </div>
  );
}
