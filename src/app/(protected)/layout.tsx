'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { TopBar } from '@/components/layout/TopBar';
import { BottomNav } from '@/components/layout/BottomNav';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { ToastProvider } from '@/components/ui/ToastProvider';
import { ConfirmProvider } from '@/components/ui/ConfirmDialog';
import { Spinner } from '@/components/ui/Spinner';
import { apiFetch, ApiError } from '@/lib/api';
import { Usuario, UsuarioResumen } from '@/types';

interface AuthContextType {
  user: UsuarioResumen | null;
  fullProfile: Usuario | null;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  fullProfile: null,
  refreshProfile: async () => {},
});

export const useAuth = () => useContext(AuthContext);

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState<UsuarioResumen | null>(null);
  const [fullProfile, setFullProfile] = useState<Usuario | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchFullProfile = useCallback(async () => {
    const data = await apiFetch<Usuario>('/auth/me');
    setFullProfile(data);
    setUser({
      id: data.id,
      nombre: data.nombre,
      email: data.email,
      rol: data.rol,
      empresa_id: data.empresa_id,
    } as UsuarioResumen);
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        await fetchFullProfile();
      } catch (err) {
        if (active) {
          if (err instanceof ApiError && err.status === 401) {
            router.replace('/login');
          } else {
            router.replace('/login');
          }
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [router, fetchFullProfile]);

  if (isLoading || !user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col justify-center items-center">
        <Spinner size="lg" />
        <span className="text-xs text-zinc-500 font-medium mt-3">Validando credenciales...</span>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, fullProfile, refreshProfile: fetchFullProfile }}>
      <ToastProvider>
        <ConfirmProvider>
          <div className="flex h-screen bg-slate-50 overflow-hidden">
            {/* Persistent Left Sidebar */}
            <div className="hidden md:flex shrink-0">
              <Sidebar />
            </div>

            {/* Right Main Panel */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
              {/* Persistent Header */}
              <div className="fixed top-0 left-0 right-0 md:static z-30 shrink-0">
                <TopBar />
              </div>

              {/* Scrolling Main Content */}
              <main className="flex-1 overflow-y-auto pt-20 pb-24 md:py-7 px-4 md:px-8">
                <div className="max-w-7xl mx-auto flex flex-col gap-6">
                  {children}
                </div>
              </main>

              {/* Mobile Bottom Navigation Bar */}
              <BottomNav />
            </div>
          </div>

          <CommandPalette />
        </ConfirmProvider>
      </ToastProvider>
    </AuthContext.Provider>
  );
}
