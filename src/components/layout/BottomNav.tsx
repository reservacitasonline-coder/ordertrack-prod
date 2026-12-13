'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut } from '@/lib/auth';
import { useAuth } from '@/app/(protected)/layout';

export const BottomNav: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { user } = useAuth();

  if (!user) return null;

  const isTecnico = user.rol === 'tecnico';
  const isTecnicoDetail = pathname.startsWith('/tecnico/ordenes/');

  const handleBack = () => {
    if (isTecnicoDetail) {
      router.push('/tecnico');
      return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/tecnico');
    }
  };

  const links: { href: string; label: string }[] =
    isTecnico
      ? [{ href: '/tecnico', label: 'Mis Órdenes' }]
      : user.rol === 'superadmin'
        ? [
            { href: '/empresas', label: 'Empresas' },
            { href: '/usuarios', label: 'Usuarios' },
          ]
        : [
            { href: '/ordenes', label: 'Órdenes' },
            { href: '/clientes', label: 'Clientes' },
            { href: '/plantillas', label: 'Plantillas' },
            ...(user.rol === 'admin' ? [{ href: '/usuarios', label: 'Usuarios' }] : []),
          ];

  const handleLogout = async () => {
    await signOut();
    window.location.href = '/login';
  };

  return (
    <nav
      aria-label="Navegación móvil"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF9F6]/95 backdrop-blur-sm border-t border-[#E9E6E0] px-3 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] flex items-center justify-around gap-1"
    >
      {isTecnico ? (
        <>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center justify-center min-h-[42px] px-3 py-1.5 rounded-[10px] text-[13px] font-medium text-[#6B7472] hover:text-[#B3412F] cursor-pointer"
          >
            Salir
          </button>
          {links.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center justify-center min-h-[42px] px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors duration-150 ${
                  isActive ? 'bg-[#E0EFEC] text-[#0D6A66] font-semibold' : 'text-[#6B7472]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleBack}
            aria-label="Volver atrás"
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-1.5 rounded-[10px] text-[13px] font-semibold text-[#121A19] bg-white border border-[#E9E6E0] active:scale-95 transition-all cursor-pointer"
          >
            <svg className="w-4 h-4 text-[#0D6A66]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            <span>Atrás</span>
          </button>
        </>
      ) : (
        <>
          {links.map((item) => {
            const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center justify-center min-h-[42px] px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors duration-150 ${
                  isActive ? 'bg-[#E0EFEC] text-[#0D6A66] font-semibold' : 'text-[#6B7472]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center justify-center min-h-[42px] px-3 py-1.5 rounded-[10px] text-[13px] font-medium text-[#6B7472] hover:text-[#B3412F] cursor-pointer"
          >
            Salir
          </button>
        </>
      )}
    </nav>
  );
};
