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
                : user.rol === 'operador'
                  ? '/ordenes'
                  : '/dashboard';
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
      setError('Ingrese su correo corporativo y contraseña.');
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
            : user?.rol === 'operador'
              ? '/ordenes'
              : '/dashboard';
      router.replace(dest);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas. Verifique sus datos e intente nuevamente.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-[400px]">
      {/* Corporate Brand Header */}
      <div className="text-center mb-8">
        <div className="inline-flex w-12 h-12 rounded-xl bg-teal-600 items-center justify-center text-white shadow-md shadow-teal-950/15 mb-4">
          <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2" />
            <rect x="9" y="3" width="6" height="4" rx="1" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 13l2 2 4-4" />
          </svg>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">OrderTrack</h1>
        <p className="text-xs text-zinc-500 mt-1.5">
          Gestión corporativa de Órdenes de Trabajo y Servicios en Campo
        </p>
      </div>

      {/* Card Form */}
      <div className="bg-white border border-zinc-200/90 rounded-2xl p-6 sm:p-8 shadow-sm shadow-zinc-950/5">
        <div className="mb-6">
          <h2 className="text-base font-semibold text-zinc-900">Iniciar sesión</h2>
          <p className="text-xs text-zinc-500 mt-1">Acceda con su cuenta corporativa asignada.</p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium leading-relaxed flex items-start gap-2"
          >
            <svg className="w-4 h-4 text-red-600 shrink-0 mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <Input
            label="Correo corporativo"
            type="email"
            placeholder="nombre@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />

          <div className="relative">
            <Input
              label="Contraseña"
              type={showPassword ? 'text' : 'password'}
              placeholder="Ingrese su contraseña"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
              className="absolute right-2.5 top-[30px] p-1 text-zinc-400 hover:text-zinc-700 rounded transition-colors cursor-pointer"
            >
              {showPassword ? (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                </svg>
              ) : (
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                </svg>
              )}
            </button>
          </div>

          <Button type="submit" isLoading={isLoading} className="w-full mt-2">
            Ingresar al sistema
          </Button>

          <div className="pt-1 text-center">
            <Link href="/recuperar" className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline underline-offset-2">
              ¿Olvidó su contraseña?
            </Link>
          </div>
        </form>
      </div>

      <p className="text-center text-[11px] text-zinc-400 mt-6">
        Acceso restringido a personal autorizado · Conexión cifrada
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex-1 flex flex-col justify-center items-center min-h-screen bg-slate-50 px-4 py-12">
      <Suspense
        fallback={
          <div className="flex flex-col items-center">
            <Spinner size="lg" />
            <span className="text-xs text-zinc-500 font-medium mt-3">Cargando acceso...</span>
          </div>
        }
      >
        <LoginForm />
      </Suspense>
    </div>
  );
}
