'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '../layout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Spinner } from '@/components/ui/Spinner';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/ToastProvider';
import { apiFetch } from '@/lib/api';
import { Empresa } from '@/types';

export default function EmpresasPage() {
  const router = useRouter();
  const { user } = useAuth();
  const toast = useToast();

  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isCrearOpen, setIsCrearOpen] = useState(false);
  const [nombre, setNombre] = useState('');
  const [ruc, setRuc] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [crearLoading, setCrearLoading] = useState(false);
  const [crearError, setCrearError] = useState<string | null>(null);

  const fetchEmpresas = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<Empresa[]>('/empresas');
      setEmpresas(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar empresas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user && user.rol !== 'superadmin') {
      router.replace(user.rol === 'tecnico' ? '/tecnico' : '/ordenes');
      return;
    }
    Promise.resolve().then(() => fetchEmpresas());
  }, [user, router, fetchEmpresas]);

  const handleCrearEmpresa = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!nombre.trim() || !ruc.trim()) {
      setCrearError('Nombre y RUC son obligatorios.');
      return;
    }

    setCrearLoading(true);
    setCrearError(null);
    try {
      await apiFetch<Empresa>('/empresas', {
        method: 'POST',
        body: JSON.stringify({
          nombre: nombre.trim(),
          ruc: ruc.trim(),
          api_key: apiKey.trim() || undefined,
          activo: true,
        }),
      });
      toast.success('Empresa registrada.');
      setNombre('');
      setRuc('');
      setApiKey('');
      setIsCrearOpen(false);
      fetchEmpresas();
    } catch (err) {
      setCrearError(err instanceof Error ? err.message : 'Error al registrar la empresa.');
    } finally {
      setCrearLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
      <div className="max-w-4xl mx-auto px-6 py-7 flex flex-col gap-5">
        <header className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E9E6E0]">
          <div>
            <h1 className="text-[20px] font-semibold text-[#121A19]">Empresas</h1>
            <p className="text-[13px] text-[#6B7472] mt-0.5">
              Administración de empresas registradas en la plataforma.
            </p>
          </div>
          <Button onClick={() => setIsCrearOpen(true)}>+ Nueva empresa</Button>
        </header>

        {loading ? (
          <div className="py-12 flex justify-center">
            <Spinner size="md" />
          </div>
        ) : error ? (
          <ErrorMessage message={error} retry={fetchEmpresas} />
        ) : empresas.length === 0 ? (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-10 text-center">
            <p className="text-[14px] font-medium text-[#121A19]">No hay empresas registradas</p>
          </div>
        ) : (
          <div className="bg-white border border-[#E9E6E0] rounded-[14px] overflow-hidden shadow-card-soft">
            <table className="w-full text-left border-collapse text-[13.5px]">
              <thead>
                <tr className="border-b border-[#E9E6E0] bg-[#FAF9F6] text-[12px] text-[#6B7472]">
                  <th className="py-3 px-4 font-medium">Empresa</th>
                  <th className="py-3 px-4 font-medium">RUC</th>
                  <th className="py-3 px-4 font-medium">Estado</th>
                  <th className="py-3 px-4 font-medium text-right">Detalle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E9E6E0]">
                {empresas.map((emp) => (
                  <tr key={emp.id} className="hover:bg-[#FAF9F6]/60 transition-colors">
                    <td className="py-3 px-4 font-medium text-[#121A19]">{emp.nombre}</td>
                    <td className="py-3 px-4 text-[#6B7472] tabular-nums">{emp.ruc}</td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center gap-1.5 text-[12.5px]">
                        <span className={`w-2 h-2 rounded-full ${emp.activo ? 'bg-[#0D6A66]' : 'bg-[#9AA19F]'}`} />
                        {emp.activo ? 'Activa' : 'Inactiva'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <Link
                        href={`/empresas/${emp.id}`}
                        className="text-[12.5px] font-medium text-[#0D6A66] hover:text-[#0B4F4C]"
                      >
                        Abrir →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal
        isOpen={isCrearOpen}
        onClose={() => setIsCrearOpen(false)}
        title="Nueva empresa"
        footer={
          <>
            <Button variant="secondary" onClick={() => setIsCrearOpen(false)} disabled={crearLoading}>
              Cancelar
            </Button>
            <Button onClick={() => handleCrearEmpresa()} isLoading={crearLoading}>
              Registrar
            </Button>
          </>
        }
      >
        <form onSubmit={handleCrearEmpresa} className="flex flex-col gap-4">
          {crearError && (
            <div role="alert" className="p-3 bg-[#FFF5DC] border border-[#F2DCA6] rounded-[11px] text-[13px] text-[#B3412F] font-medium">
              {crearError}
            </div>
          )}
          <Input label="Nombre *" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
          <Input label="RUC *" value={ruc} onChange={(e) => setRuc(e.target.value)} required />
          <Input label="API Key (opcional)" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        </form>
      </Modal>
    </div>
  );
}
