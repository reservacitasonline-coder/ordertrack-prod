'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { createClient } from '@/lib/supabase/client';

export default function RecuperarPage() {
  const [email, setEmail] = useState('');
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setCargando(true);
    setError(null);
    const { error: err } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/restablecer`,
    });
    setCargando(false);
    if (err && err.status !== 400) {
      setError('No se pudo enviar el correo. Intente de nuevo en unos minutos.');
      return;
    }
    setEnviado(true);
  };

  return (
    <main className="flex-1 flex flex-col justify-center items-center min-h-screen bg-[#FAF9F6] px-5">
      <div className="w-full max-w-[390px] bg-white border border-[#E9E6E0] rounded-[14px] p-7 shadow-card-soft">
        <h1 className="text-[16px] font-semibold text-[#121A19] mb-4">Recuperar contraseña</h1>
        {enviado ? (
          <p className="text-[13px] text-[#6B7472] leading-relaxed">
            Si el correo está registrado, recibirá un enlace para crear una nueva contraseña. Revise también la carpeta de spam.
          </p>
        ) : (
          <form onSubmit={enviar} className="flex flex-col gap-4">
            {error && (
              <div className="p-3 rounded-[11px] bg-[#FFF5DC] border border-[#F2DCA6] text-[13px] text-[#B3412F]">
                {error}
              </div>
            )}
            <Input
              label="Correo electrónico"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
            />
            <Button type="submit" isLoading={cargando} className="w-full">
              Enviar enlace
            </Button>
          </form>
        )}
        <Link href="/login" className="block mt-5 text-[13px] text-[#0D6A66] hover:underline text-center">
          Volver a iniciar sesión
        </Link>
      </div>
    </main>
  );
}
