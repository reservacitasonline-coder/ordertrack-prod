'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Sidebar } from '@/components/layout/Sidebar';
import { BottomNav } from '@/components/layout/BottomNav';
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
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col justify-center items-center">
        <Spinner size="lg" />
        <span className="text-[13px] text-[#6B7472] font-medium mt-3">Validando sesión...</span>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, fullProfile, refreshProfile: fetchFullProfile }}>
      <ToastProvider>
        <ConfirmProvider>
          <div className="flex h-screen bg-[#FAF9F6] text-[#121A19] overflow-hidden">
            {/* Persistent 64px Left Rail */}
            <div className="hidden md:flex shrink-0">
              <Sidebar />
            </div>

            {/* Main Content Area (full bleed so /ordenes owns its 3 columns cleanly) */}
            <div className="flex-1 flex flex-col min-w-0 overflow-hidden pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">
              {children}
            </div>

            {/* Mobile Bottom Navigation */}
            <BottomNav />
          </div>
        </ConfirmProvider>
      </ToastProvider>
    </AuthContext.Provider>
  );
}
