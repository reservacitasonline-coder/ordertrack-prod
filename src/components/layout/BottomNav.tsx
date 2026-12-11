'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from '@/lib/auth';
import { useAuth } from '@/app/(protected)/layout';

export const BottomNav: React.FC = () => {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const links: { href: string; label: string }[] =
    user.rol === 'tecnico'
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
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF9F6]/95 backdrop-blur-sm border-t border-[#E9E6E0] px-3 py-2 pb-safe flex items-center justify-around"
    >
      {links.map((item) => {
        const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`px-3 py-1.5 rounded-[9px] text-[13px] font-medium transition-colors duration-150 ${
              isActive ? 'bg-[#E0EFEC] text-[#0D6A66]' : 'text-[#6B7472]'
            }`}
          >
            {item.label}
          </Link>
        );
      })}
      <button
        type="button"
        onClick={handleLogout}
        className="px-3 py-1.5 rounded-[9px] text-[13px] font-medium text-[#6B7472] hover:text-[#B3412F] cursor-pointer"
      >
        Salir
      </button>
    </nav>
  );
};
