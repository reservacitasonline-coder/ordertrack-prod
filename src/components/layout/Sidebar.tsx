'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from '@/lib/auth';
import { clearOfflineData } from '@/lib/offline-sync';
import { useAuth } from '@/app/(protected)/layout';
import { ROL_LABELS } from '@/lib/constants';

interface RailItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

export const Sidebar: React.FC = () => {
  const pathname = usePathname();
  const { user } = useAuth();

  const handleLogout = async () => {
    await clearOfflineData().catch(() => {});
    await signOut();
    window.location.href = '/login';
  };

  const items: RailItem[] = [];

  if (user?.rol === 'tecnico') {
    items.push({
      href: '/tecnico',
      label: 'Mis Órdenes',
      icon: (
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
          <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
      ),
    });
  } else if (user?.rol === 'superadmin') {
    items.push(
      {
        href: '/empresas',
        label: 'Empresas',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
        ),
      },
      {
        href: '/usuarios',
        label: 'Usuarios',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      }
    );
  } else {
    items.push(
      {
        href: '/ordenes',
        label: 'Órdenes de Trabajo',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
          </svg>
        ),
      },
      {
        href: '/clientes',
        label: 'Clientes',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
      },
      {
        href: '/plantillas',
        label: 'Plantillas',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        ),
      }
    );

    if (user?.rol === 'admin') {
      items.push({
        href: '/usuarios',
        label: 'Usuarios',
        icon: (
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
          </svg>
        ),
      });
    }
  }

  const initials = user?.nombre
    ? user.nombre
        .split(' ')
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase()
    : 'OT';

  return (
    <aside
      aria-label="Navegación principal"
      className="w-16 bg-[#FAF9F6] border-r border-[#E9E6E0] flex flex-col items-center py-4 h-screen shrink-0 select-none"
    >
      {/* Logo tile */}
      <Link
        href={user?.rol === 'tecnico' ? '/tecnico' : user?.rol === 'superadmin' ? '/empresas' : '/ordenes'}
        title="OrderTrack"
        aria-label="OrderTrack"
        className="w-10 h-10 rounded-[11px] bg-[#0B4F4C] text-white flex items-center justify-center mb-6 transition-colors duration-150 hover:bg-[#0D6A66]"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 17V9a2 2 0 012-2h1a2 2 0 012 2v8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M10 9a2 2 0 012-2h1a2 2 0 012 2v4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="15" cy="16.5" r="1.5" fill="currentColor" />
        </svg>
      </Link>

      {/* Rail navigation */}
      <nav className="flex-1 flex flex-col items-center gap-2">
        {items.map((item) => {
          const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => {
                if (item.href === '/ordenes' && typeof window !== 'undefined') {
                  window.dispatchEvent(new CustomEvent('ordertrack:ordenes-list', { cancelable: true }));
                }
              }}
              title={item.label}
              aria-label={item.label}
              aria-current={isActive ? 'page' : undefined}
              className={`w-10 h-10 rounded-[11px] flex items-center justify-center transition-colors duration-150 ${
                isActive
                  ? 'bg-[#E0EFEC] text-[#0D6A66]'
                  : 'text-[#6B7472] hover:bg-[#F1EFEA] hover:text-[#121A19]'
              }`}
            >
              {item.icon}
            </Link>
          );
        })}
      </nav>

      {/* User & Logout */}
      <div className="flex flex-col items-center gap-2.5 pt-3 border-t border-[#E9E6E0] w-10">
        {user && (
          <div
            title={`${user.nombre} · ${ROL_LABELS[user.rol]}`}
            className="w-9 h-9 rounded-full bg-[#EEF6F4] border border-[#E0EFEC] text-[#0D6A66] text-[12px] font-semibold flex items-center justify-center"
          >
            {initials}
          </div>
        )}
        <button
          type="button"
          onClick={handleLogout}
          title="Cerrar sesión"
          aria-label="Cerrar sesión"
          className="w-10 h-10 rounded-[11px] flex items-center justify-center text-[#6B7472] hover:bg-[#F1EFEA] hover:text-[#B3412F] transition-colors duration-150 cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
          </svg>
        </button>
      </div>
    </aside>
  );
};
