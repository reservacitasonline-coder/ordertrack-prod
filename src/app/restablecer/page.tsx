'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { createClient } from '@/lib/supabase/client';

export default function RestablecerPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [repetir, setRepetir] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.');
    if (password !== repetir) return setError('Las contraseñas no coinciden.');
    setCargando(true);
    setError(null);
    const { error: err } = await createClient().auth.updateUser({ password });
    setCargando(false);
    if (err) return setError(err.message);
    router.replace('/');
  };

  return (
    <main className="flex-1 flex flex-col justify-center items-center min-h-screen bg-[#FAF9F6] px-5">
      <div className="w-full max-w-[390px] bg-white border border-[#E9E6E0] rounded-[14px] p-7 shadow-card-soft">
        <h1 className="text-[16px] font-semibold text-[#121A19] mb-4">Nueva contraseña</h1>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          {error && (
            <div className="p-3 rounded-[11px] bg-[#FFF5DC] border border-[#F2DCA6] text-[13px] text-[#B3412F]">
              {error}
            </div>
          )}
          <Input
            label="Nueva contraseña"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            autoComplete="new-password"
          />
          <Input
            label="Repetir contraseña"
            type="password"
            value={repetir}
            onChange={(e) => setRepetir(e.target.value)}
            required
            autoComplete="new-password"
          />
          <Button type="submit" isLoading={cargando} className="w-full">
            Guardar contraseña
          </Button>
        </form>
      </div>
    </main>
  );
}
