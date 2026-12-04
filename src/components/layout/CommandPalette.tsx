'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/(protected)/layout';
import { apiFetch } from '@/lib/api';
import { ESTADO_LABELS } from '@/lib/constants';
import type { OrdenTrabajo, Cliente } from '@/types';

interface CommandItem {
  id: string;
  group: string;
  label: string;
  subtitle?: string;
  href: string;
}

export const CommandPalette: React.FC = () => {
  const router = useRouter();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [ordenes, setOrdenes] = useState<OrdenTrabajo[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const closePalette = () => {
    setOpen(false);
    setQuery('');
    setActiveIndex(0);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => {
          if (prev) {
            setQuery('');
            setActiveIndex(0);
          }
          return !prev;
        });
      } else if (e.key === 'Escape' && open) {
        closePalette();
      }
    };
    const onOpenEvent = () => setOpen(true);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('open-command-palette', onOpenEvent);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('open-command-palette', onOpenEvent);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 20);

    if (!user || user.rol === 'superadmin') return;

    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setLoadingResults(true);
      const reqs: Promise<void>[] = [];
      if (user.rol === 'tecnico') {
        reqs.push(
          apiFetch<{ items?: OrdenTrabajo[] } | OrdenTrabajo[]>('/tecnico/ordenes')
            .then((res) => {
              if (!active) return;
              setOrdenes(Array.isArray(res) ? res : res.items || []);
            })
            .catch(() => {})
        );
      } else {
        reqs.push(
          apiFetch<{ items?: OrdenTrabajo[] } | OrdenTrabajo[]>('/ordenes?page_size=40')
            .then((res) => {
              if (!active) return;
              setOrdenes(Array.isArray(res) ? res : res.items || []);
            })
            .catch(() => {})
        );
        reqs.push(
          apiFetch<{ items?: Cliente[] } | Cliente[]>('/clientes')
            .then((res) => {
              if (!active) return;
              setClientes(Array.isArray(res) ? res : res.items || []);
            })
            .catch(() => {})
        );
      }

      Promise.all(reqs).finally(() => {
        if (active) setLoadingResults(false);
      });
    });

    return () => {
      active = false;
    };
  }, [open, user]);

  const navItems = useMemo<CommandItem[]>(() => {
    if (!user) return [];
    if (user.rol === 'tecnico') {
      return [
        { id: 'nav-tec', group: 'Navegación', label: 'Mis Órdenes (Campo)', subtitle: 'Bandeja de trabajos asignados', href: '/tecnico' },
        { id: 'nav-inv', group: 'Navegación', label: 'Kit Vehicular Stock', subtitle: 'Inventario asignado en vehículo', href: '/inventario/transferir' },
      ];
    }
    if (user.rol === 'superadmin') {
      return [
        { id: 'nav-emp', group: 'Administración', label: 'Empresas (Tenants)', subtitle: 'Gestión multi-empresa', href: '/empresas' },
        { id: 'nav-usr', group: 'Administración', label: 'Gestionar Usuarios', subtitle: 'Cuentas y roles globales', href: '/usuarios' },
      ];
    }
    const items: CommandItem[] = [
      { id: 'nav-dash', group: 'Navegación', label: 'Dashboard Ejecutivo', subtitle: 'Indicadores, SLA y carga operativa', href: '/dashboard' },
      { id: 'nav-ot', group: 'Navegación', label: 'Órdenes de Trabajo', subtitle: 'Tabla, Kanban y Agenda de despacho', href: '/ordenes' },
      { id: 'nav-cli', group: 'Navegación', label: 'Clientes y Contratos', subtitle: 'Cartera, SLAs y prioridades', href: '/clientes' },
      { id: 'nav-eq', group: 'Navegación', label: 'Equipos y Activos', subtitle: 'Inventario técnico por cliente', href: '/equipos' },
      { id: 'nav-pl', group: 'Navegación', label: 'Plantillas y Seguridad', subtitle: 'Checklists técnicos y protocolos', href: '/plantillas' },
      { id: 'nav-rep', group: 'Navegación', label: 'Catálogo de Repuestos', subtitle: 'Materiales y unidades', href: '/repuestos' },
      { id: 'nav-inv', group: 'Navegación', label: 'Kit Vehicular Stock', subtitle: 'Transferencias a técnicos', href: '/inventario/transferir' },
    ];
    if (user.rol === 'admin') {
      items.push({ id: 'nav-usr', group: 'Administración', label: 'Gestionar Usuarios', subtitle: 'Técnicos, operadores y permisos', href: '/usuarios' });
    }
    return items;
  }, [user]);

  const filteredItems = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandItem[] = [];

    for (const item of navItems) {
      if (!q || item.label.toLowerCase().includes(q) || (item.subtitle || '').toLowerCase().includes(q)) {
        list.push(item);
      }
    }

    const matchingOts = ordenes
      .filter((o) => {
        if (!q) return true;
        return (
          o.codigo_interno.toLowerCase().includes(q) ||
          o.titulo.toLowerCase().includes(q) ||
          (o.cliente?.nombre || '').toLowerCase().includes(q)
        );
      })
      .slice(0, q ? 8 : 5);

    for (const ot of matchingOts) {
      list.push({
        id: `ot-${ot.id}`,
        group: 'Órdenes de Trabajo',
        label: `${ot.codigo_interno} — ${ot.titulo}`,
        subtitle: `${ot.cliente?.nombre || 'Cliente'} · ${ESTADO_LABELS[ot.estado] || ot.estado}`,
        href: user?.rol === 'tecnico' ? `/tecnico/ordenes/${ot.id}` : `/ordenes/${ot.id}`,
      });
    }

    if (q && clientes.length > 0) {
      const matchingClientes = clientes
        .filter((c) => c.nombre.toLowerCase().includes(q) || (c.ruc || '').toLowerCase().includes(q))
        .slice(0, 5);
      for (const c of matchingClientes) {
        list.push({
          id: `cli-${c.id}`,
          group: 'Clientes',
          label: c.nombre,
          subtitle: `RUC ${c.ruc}`,
          href: `/clientes/${c.id}`,
        });
      }
    }

    return list;
  }, [navItems, ordenes, clientes, query, user?.rol]);

  const handleSelect = (item: CommandItem) => {
    closePalette();
    router.push(item.href);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, filteredItems.length - 1)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filteredItems[activeIndex]) {
      e.preventDefault();
      handleSelect(filteredItems[activeIndex]);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Búsqueda rápida"
    >
      <div
        className="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs animate-fade-in"
        onClick={closePalette}
      />
      <div className="relative z-10 w-full max-w-lg bg-white border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden animate-slide-up">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-zinc-100">
          <svg className="w-4 h-4 text-zinc-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
          </svg>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Buscar orden (OT-00001), cliente o ir a sección..."
            className="w-full text-sm text-zinc-900 placeholder:text-zinc-400 focus:outline-none bg-transparent"
          />
          <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono text-zinc-400 bg-zinc-100 border border-zinc-200 rounded">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {filteredItems.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-500">
              {loadingResults ? 'Buscando en el sistema...' : 'No se encontraron coincidencias.'}
            </div>
          ) : (
            filteredItems.map((item, idx) => {
              const showGroup = idx === 0 || filteredItems[idx - 1].group !== item.group;
              const isSelected = idx === activeIndex;
              return (
                <React.Fragment key={item.id}>
                  {showGroup && (
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => handleSelect(item)}
                    className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                      isSelected ? 'bg-teal-50 text-teal-950' : 'text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{item.label}</p>
                      {item.subtitle && (
                        <p className="text-[11px] text-zinc-500 truncate mt-0.5">{item.subtitle}</p>
                      )}
                    </div>
                    <svg className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-teal-600' : 'text-zinc-300'}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 bg-zinc-50 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-400">
          <span>Usa las flechas y Enter para navegar</span>
          <span className="font-mono">Ctrl K</span>
        </div>
      </div>
    </div>
  );
};
