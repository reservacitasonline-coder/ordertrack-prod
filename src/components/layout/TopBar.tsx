'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/app/(protected)/layout';
import { apiFetch } from '@/lib/api';
import { ROL_LABELS } from '@/lib/constants';
import type { Empresa } from '@/types';

const SEGMENT_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  ordenes: 'Órdenes de Trabajo',
  clientes: 'Clientes y Contratos',
  equipos: 'Equipos y Activos',
  plantillas: 'Plantillas y Seguridad',
  repuestos: 'Catálogo Repuestos',
  inventario: 'Inventario',
  transferir: 'Kit Vehicular',
  usuarios: 'Usuarios',
  empresas: 'Empresas',
  tecnico: 'Mis Órdenes',
};

export const TopBar: React.FC = () => {
  const pathname = usePathname();
  const { user } = useAuth();
  const [empresaNombre, setEmpresaNombre] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.empresa_id) return;
    let active = true;
    apiFetch<Empresa>(`/empresas/${user.empresa_id}`)
      .then((emp) => {
        if (active && emp?.nombre) setEmpresaNombre(emp.nombre);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user?.empresa_id]);

  const breadcrumbs = useMemo(() => {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) return [{ label: 'Inicio', href: '/', clickable: true }];

    const NON_ROUTABLE = new Set(['/inventario', '/tecnico/ordenes']);
    const items: { label: string; href: string; clickable: boolean }[] = [];
    let current = '';
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      current += `/${seg}`;
      // En /tecnico/ordenes/[id], omitir el segmento contenedor sin página propia
      if (current === '/tecnico/ordenes') continue;
      const isNumeric = /^\d+$/.test(seg);
      const label = isNumeric
        ? `Orden #${seg}`
        : SEGMENT_LABELS[seg] || seg.charAt(0).toUpperCase() + seg.slice(1);
      items.push({ label, href: current, clickable: !NON_ROUTABLE.has(current) });
    }
    return items;
  }, [pathname]);

  return (
    <header className="h-16 bg-white/95 backdrop-blur-xs border-b border-zinc-200/80 px-4 md:px-6 flex items-center justify-between gap-4 shrink-0">
      {/* Clickable Breadcrumbs */}
      <nav aria-label="Ruta de navegación" className="flex items-center gap-1.5 text-sm min-w-0">
        {breadcrumbs.map((crumb, idx) => {
          const isLast = idx === breadcrumbs.length - 1;
          return (
            <React.Fragment key={crumb.href}>
              {idx > 0 && (
                <svg className="w-3.5 h-3.5 text-zinc-300 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              )}
              {isLast || !crumb.clickable ? (
                <span className={isLast ? 'font-semibold text-zinc-900 truncate' : 'font-medium text-zinc-500 truncate'}>
                  {crumb.label}
                </span>
              ) : (
                <Link
                  href={crumb.href}
                  className="font-medium text-zinc-500 hover:text-zinc-900 transition-colors truncate"
                >
                  {crumb.label}
                </Link>
              )}
            </React.Fragment>
          );
        })}
      </nav>

      {/* Right controls: Quick Search + Tenant Context */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event('open-command-palette'))}
          aria-label="Abrir búsqueda rápida"
          className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 text-xs text-zinc-500 bg-zinc-50 hover:bg-zinc-100 border border-zinc-200/90 rounded-lg transition-colors cursor-pointer"
        >
          <svg className="w-3.5 h-3.5 text-zinc-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <span className="hidden sm:inline">Buscar...</span>
          <kbd className="hidden sm:inline px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-white border border-zinc-200 rounded">
            Ctrl K
          </kbd>
        </button>

        {user && (
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth < 768) {
                window.dispatchEvent(new Event('open-mobile-menu'));
              }
            }}
            className="flex items-center gap-2.5 text-left focus:outline-none cursor-pointer md:cursor-default"
            title={user.nombre ? `${user.nombre} (${ROL_LABELS[user.rol] || user.rol})` : 'Usuario'}
          >
            <div className="flex flex-col text-right leading-tight">
              <span className="text-xs font-semibold text-zinc-900 max-w-[140px] sm:max-w-[200px] truncate">
                {user.rol === 'superadmin' ? 'Superadmin Global' : empresaNombre || 'Mi empresa'}
              </span>
              <span className="text-[10px] text-zinc-500 font-medium">
                {user.rol === 'superadmin' ? 'Panel de Control SaaS' : ROL_LABELS[user.rol]}
              </span>
            </div>
            <div className="w-8 h-8 rounded-lg bg-teal-50 border border-teal-200/70 flex items-center justify-center text-teal-800 font-semibold text-xs uppercase shrink-0">
              {user.rol === 'superadmin'
                ? 'SA'
                : (empresaNombre || user.nombre || 'OT')
                    .split(' ')
                    .map((w) => w[0])
                    .join('')
                    .slice(0, 2)}
            </div>
          </button>
        )}
      </div>
    </header>
  );
};
