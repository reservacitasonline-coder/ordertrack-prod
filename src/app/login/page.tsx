'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { signIn } from '@/lib/auth';
import type { CurrentUser } from '@/types';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    fetch('/api/auth/me')
      .then((r) => (r.ok ? r.json() : null))
      .then((user: CurrentUser | null) => {
        if (user) {
          const dest =
            user.rol === 'superadmin'
              ? '/empresas'
              : user.rol === 'tecnico'
                ? '/tecnico'
                : '/ordenes';
          router.replace(dest);
        }
      })
      .catch(() => {});

    if (searchParams.get('expired') === 'true') {
      Promise.resolve().then(() => {
        setError('Su sesión ha expirado. Inicie sesión nuevamente para continuar.');
      });
    }
  }, [router, searchParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Ingrese su correo y contraseña.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
      const res = await fetch('/api/auth/me');
      const user: CurrentUser | null = res.ok ? await res.json() : null;
      const dest =
        user?.rol === 'superadmin'
          ? '/empresas'
          : user?.rol === 'tecnico'
            ? '/tecnico'
            : '/ordenes';
      router.replace(dest);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[390px]">
      <div className="text-center mb-8">
        <div className="inline-flex w-11 h-11 rounded-[11px] bg-[#0B4F4C] items-center justify-center text-white mb-4">
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M5 17V9a2 2 0 012-2h1a2 2 0 012 2v8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <path d="M10 9a2 2 0 012-2h1a2 2 0 012 2v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="15" cy="16.5" r="1.5" fill="currentColor" />
          </svg>
        </div>
        <h1 className="text-[24px] font-semibold tracking-tight text-[#121A19]">OrderTrack</h1>
        <p className="text-[13px] text-[#6B7472] mt-1">Control de Órdenes de Trabajo</p>
      </div>

      <div className="bg-white border border-[#E9E6E0] rounded-[14px] p-7 shadow-card-soft">
        <h2 className="text-[16px] font-semibold text-[#121A19] mb-1">Iniciar sesión</h2>
        <p className="text-[13px] text-[#6B7472] mb-5">Acceda con su cuenta asignada.</p>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-[11px] bg-[#FFF5DC] border border-[#F2DCA6] text-[13px] text-[#B3412F] font-medium"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Correo electrónico"
            type="email"
            placeholder="nombre@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="text-[12px] font-medium text-[#6B7472]">
                Contraseña
              </label>
              <Link href="/recuperar" className="text-[12px] text-[#0D6A66] hover:underline">
                ¿Olvidó su contraseña?
              </Link>
            </div>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full px-3 py-2 pr-14 text-[14px] text-[#121A19] bg-white border border-[#E9E6E0] rounded-[9px] placeholder-[#9AA19F] focus:outline-none focus:ring-2 focus:ring-[#0D6A66] focus:border-transparent"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[12px] text-[#6B7472] hover:text-[#121A19] cursor-pointer"
              >
                {showPassword ? 'Ocultar' : 'Ver'}
              </button>
            </div>
          </div>

          <Button type="submit" isLoading={isLoading} className="w-full mt-1">
            Ingresar
          </Button>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-5">
      <Suspense fallback={<Spinner size="lg" />}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
