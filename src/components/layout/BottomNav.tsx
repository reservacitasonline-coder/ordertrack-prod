'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { signOut } from '@/lib/auth';
import { clearOfflineData } from '@/lib/offline-sync';
import { useAuth } from '@/app/(protected)/layout';
import { useConfirm } from '@/components/ui/ConfirmDialog';
import { ROL_LABELS } from '@/lib/constants';

interface NavTab {
  key: string;
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  danger?: boolean;
  icon: React.ReactNode;
}

const Icons = {
  orders: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
    </svg>
  ),
  closed: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  ),
  clients: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
    </svg>
  ),
  templates: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  ),
  companies: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
    </svg>
  ),
  users: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
    </svg>
  ),
  profile: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
  ),
  back: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
    </svg>
  ),
  logout: (
    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
    </svg>
  ),
};

const BottomNavInner: React.FC = () => {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const confirm = useConfirm();
  const [showProfileSheet, setShowProfileSheet] = useState(false);

  useEffect(() => {
    if (!showProfileSheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowProfileSheet(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showProfileSheet]);

  if (!user) return null;

  const isTecnico = user.rol === 'tecnico';
  const isTecnicoDetail = pathname.startsWith('/tecnico/ordenes/');
  const currentTabParam = searchParams.get('tab');

  const homeHref =
    user.rol === 'tecnico'
      ? '/tecnico'
      : user.rol === 'superadmin'
        ? '/empresas'
        : '/ordenes';

  const handleBack = () => {
    setShowProfileSheet(false);
    if (isTecnicoDetail) {
      router.push('/tecnico');
      return;
    }
    if (pathname === '/ordenes' && typeof window !== 'undefined') {
      const ev = new CustomEvent('ordertrack:ordenes-list', { cancelable: true });
      const notCancelled = window.dispatchEvent(ev);
      if (!notCancelled) return;
    }
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push(homeHref);
    }
  };

  const handleLogout = async () => {
    setShowProfileSheet(false);
    const ok = await confirm({
      title: 'Cerrar sesión',
      description: '¿Deseas salir de tu cuenta en este dispositivo?',
      confirmLabel: 'Cerrar sesión',
      cancelLabel: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    await clearOfflineData().catch(() => {});
    await signOut();
    window.location.href = '/login';
  };

  const handleRefresh = () => {
    setShowProfileSheet(false);
    router.refresh();
  };

  const initials = user.nombre
    ? user.nombre
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'OT';

  const tabs: NavTab[] = isTecnico
    ? [
        {
          key: 'salir',
          label: 'Salir',
          onClick: handleLogout,
          danger: true,
          icon: Icons.logout,
        },
        {
          key: 'activas',
          label: 'Activas',
          href: '/tecnico',
          active:
            !showProfileSheet &&
            (isTecnicoDetail || (pathname === '/tecnico' && currentTabParam !== 'cerradas')),
          icon: Icons.orders,
        },
        {
          key: 'cerradas',
          label: 'Cerradas',
          href: '/tecnico?tab=cerradas',
          active: !showProfileSheet && pathname === '/tecnico' && currentTabParam === 'cerradas',
          icon: Icons.closed,
        },
        {
          key: 'perfil',
          label: 'Perfil',
          onClick: () => setShowProfileSheet((prev) => !prev),
          active: showProfileSheet,
          icon: Icons.profile,
        },
        {
          key: 'atras',
          label: 'Atrás',
          onClick: handleBack,
          icon: Icons.back,
        },
      ]
    : user.rol === 'superadmin'
      ? [
          {
            key: 'empresas',
            label: 'Empresas',
            href: '/empresas',
            active: !showProfileSheet && (pathname === '/empresas' || pathname.startsWith('/empresas/')),
            icon: Icons.companies,
          },
          {
            key: 'usuarios',
            label: 'Usuarios',
            href: '/usuarios',
            active: !showProfileSheet && (pathname === '/usuarios' || pathname.startsWith('/usuarios/')),
            icon: Icons.users,
          },
          {
            key: 'perfil',
            label: 'Perfil',
            onClick: () => setShowProfileSheet((prev) => !prev),
            active: showProfileSheet,
            icon: Icons.profile,
          },
          {
            key: 'atras',
            label: 'Atrás',
            onClick: handleBack,
            icon: Icons.back,
          },
        ]
      : user.rol === 'admin'
        ? [
            {
              key: 'ordenes',
              label: 'Órdenes',
              href: '/ordenes',
              active: !showProfileSheet && (pathname === '/ordenes' || pathname.startsWith('/ordenes/')),
              icon: Icons.orders,
            },
            {
              key: 'clientes',
              label: 'Clientes',
              href: '/clientes',
              active: !showProfileSheet && (pathname === '/clientes' || pathname.startsWith('/clientes/')),
              icon: Icons.clients,
            },
            {
              key: 'plantillas',
              label: 'Plantillas',
              href: '/plantillas',
              active: !showProfileSheet && (pathname === '/plantillas' || pathname.startsWith('/plantillas/')),
              icon: Icons.templates,
            },
            {
              key: 'usuarios',
              label: 'Usuarios',
              href: '/usuarios',
              active: !showProfileSheet && (pathname === '/usuarios' || pathname.startsWith('/usuarios/')),
              icon: Icons.users,
            },
            {
              key: 'perfil',
              label: 'Perfil',
              onClick: () => setShowProfileSheet((prev) => !prev),
              active: showProfileSheet,
              icon: Icons.profile,
            },
          ]
        : [
            {
              key: 'ordenes',
              label: 'Órdenes',
              href: '/ordenes',
              active: !showProfileSheet && (pathname === '/ordenes' || pathname.startsWith('/ordenes/')),
              icon: Icons.orders,
            },
            {
              key: 'clientes',
              label: 'Clientes',
              href: '/clientes',
              active: !showProfileSheet && (pathname === '/clientes' || pathname.startsWith('/clientes/')),
              icon: Icons.clients,
            },
            {
              key: 'plantillas',
              label: 'Plantillas',
              href: '/plantillas',
              active: !showProfileSheet && (pathname === '/plantillas' || pathname.startsWith('/plantillas/')),
              icon: Icons.templates,
            },
            {
              key: 'perfil',
              label: 'Perfil',
              onClick: () => setShowProfileSheet((prev) => !prev),
              active: showProfileSheet,
              icon: Icons.profile,
            },
            {
              key: 'atras',
              label: 'Atrás',
              onClick: handleBack,
              icon: Icons.back,
            },
          ];

  const gridColsClass = tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-5';

  return (
    <>
      {/* Native-style Profile Bottom Sheet */}
      {showProfileSheet && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end"
          role="dialog"
          aria-modal="true"
          aria-label="Menú de cuenta"
        >
          <div
            className="fixed inset-0 bg-[#121A19]/40 backdrop-blur-[2px]"
            onClick={() => setShowProfileSheet(false)}
          />
          <div className="relative z-10 w-full bg-[#FAF9F6] border-t border-[#E9E6E0] rounded-t-[20px] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-[0_-12px_32px_rgba(18,26,25,0.14)]">
            <div className="w-10 h-1 rounded-full bg-[#D8D3CA] mx-auto mb-4" aria-hidden="true" />

            {/* User summary */}
            <div className="flex items-center gap-3.5 pb-4 border-b border-[#E9E6E0]">
              <div className="w-11 h-11 rounded-full bg-[#E0EFEC] border border-[#BBDCD5] text-[#0D6A66] text-[14px] font-semibold flex items-center justify-center shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-semibold text-[#121A19] truncate">{user.nombre}</p>
                <p className="text-[12.5px] text-[#6B7472] truncate">{user.email}</p>
                <span className="inline-block mt-1 px-2 py-0.5 rounded-[7px] bg-[#F1EFEA] text-[#0D6A66] text-[11px] font-semibold">
                  {ROL_LABELS[user.rol]}
                </span>
              </div>
            </div>

            {/* Quick actions */}
            <div className="py-3 flex flex-col gap-1.5">
              {isTecnico ? (
                <>
                  <Link
                    href="/tecnico"
                    onClick={() => setShowProfileSheet(false)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[11px] bg-white border border-[#E9E6E0] text-[13.5px] font-medium text-[#121A19] active:scale-[0.99] transition-transform"
                  >
                    <span>Mis órdenes activas</span>
                    <span className="text-[#6B7472] text-[12px]">Ir</span>
                  </Link>
                  <Link
                    href="/tecnico?tab=cerradas"
                    onClick={() => setShowProfileSheet(false)}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[11px] bg-white border border-[#E9E6E0] text-[13.5px] font-medium text-[#121A19] active:scale-[0.99] transition-transform"
                  >
                    <span>Historial de órdenes cerradas</span>
                    <span className="text-[#6B7472] text-[12px]">Ir</span>
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  onClick={handleBack}
                  className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[11px] bg-white border border-[#E9E6E0] text-[13.5px] font-medium text-[#121A19] active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <span>Volver a la pantalla anterior</span>
                  <span className="text-[#6B7472] text-[12px]">Atrás</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRefresh}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[11px] bg-white border border-[#E9E6E0] text-[13.5px] font-medium text-[#121A19] active:scale-[0.99] transition-transform cursor-pointer"
              >
                <span>Actualizar pantalla</span>
                <span className="text-[#0D6A66] text-[12px] font-medium">Recargar</span>
              </button>

              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-[11px] bg-[#FDF5F3] border border-[#EBC6BE] text-[13.5px] font-semibold text-[#B3412F] active:scale-[0.99] transition-transform cursor-pointer mt-1"
              >
                <span>Cerrar sesión</span>
                <span className="text-[12px]">Salir</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowProfileSheet(false)}
              className="w-full py-2.5 rounded-[11px] text-[13px] font-medium text-[#6B7472] hover:text-[#121A19] cursor-pointer"
            >
              Cerrar menú
            </button>
          </div>
        </div>
      )}

      {/* Native-style Bottom Tab Bar */}
      <nav
        aria-label="Navegación móvil"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF9F6]/95 backdrop-blur-md border-t border-[#E9E6E0] shadow-[0_-4px_16px_rgba(18,26,25,0.06)] px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid ${gridColsClass} items-center`}
      >
        {tabs.map((tab) => {
          const pillClass = tab.active
            ? 'bg-[#E0EFEC] text-[#0D6A66]'
            : tab.danger
              ? 'text-[#6B7472] group-hover:text-[#B3412F]'
              : 'text-[#6B7472] group-hover:text-[#121A19]';

          const labelClass = tab.active
            ? 'text-[#0D6A66] font-semibold'
            : tab.danger
              ? 'text-[#6B7472] group-hover:text-[#B3412F] font-medium'
              : 'text-[#6B7472] font-medium';

          const content = (
            <>
              <span
                className={`w-12 h-7 rounded-full flex items-center justify-center transition-colors duration-150 ${pillClass}`}
              >
                {tab.icon}
              </span>
              <span className={`text-[10.5px] leading-tight mt-0.5 truncate max-w-full ${labelClass}`}>
                {tab.label}
              </span>
            </>
          );

          if (tab.href) {
            return (
              <Link
                key={tab.key}
                href={tab.href}
                onClick={() => {
                  setShowProfileSheet(false);
                  if (tab.href === '/ordenes' && typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('ordertrack:ordenes-list', { cancelable: true }));
                  }
                }}
                aria-current={tab.active ? 'page' : undefined}
                className="group flex flex-col items-center justify-center min-h-[52px] px-1 rounded-[10px] active:scale-95 transition-transform select-none"
              >
                {content}
              </Link>
            );
          }

          return (
            <button
              key={tab.key}
              type="button"
              onClick={tab.onClick}
              aria-pressed={tab.active || undefined}
              className="group flex flex-col items-center justify-center min-h-[52px] px-1 rounded-[10px] active:scale-95 transition-transform select-none cursor-pointer"
            >
              {content}
            </button>
          );
        })}
      </nav>
    </>
  );
};

export const BottomNav: React.FC = () => {
  return (
    <Suspense fallback={null}>
      <BottomNavInner />
    </Suspense>
  );
};
