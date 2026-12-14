'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  getLastSyncIso,
  getOutboxItems,
  isBrowserOnline,
  OutboxItem,
  removeOutboxItem,
  subscribeOfflineSync,
  syncOutbox,
} from '@/lib/offline-sync';
import { useToast } from '@/components/ui/ToastProvider';

interface SyncStatusBarProps {
  otId?: number;
  onSynced?: () => Promise<void> | void;
  compact?: boolean;
}

function formatSyncTime(iso: string | null): string {
  if (!iso) return 'Sin sincronizar';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Sin sincronizar';
  return d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

export const SyncStatusBar: React.FC<SyncStatusBarProps> = ({ otId, onSynced, compact = false }) => {
  const toast = useToast();
  const [online, setOnline] = useState(true);
  const [pendingItems, setPendingItems] = useState<OutboxItem[]>([]);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  const refreshState = useCallback(async () => {
    setOnline(isBrowserOnline());
    const items = await getOutboxItems(otId);
    setPendingItems(items);
    setLastSync(getLastSyncIso());
  }, [otId]);

  useEffect(() => {
    void Promise.resolve().then(() => refreshState());
    const unsub = subscribeOfflineSync(() => {
      void refreshState();
    });
    const onOnline = () => {
      setOnline(true);
      void syncOutbox().then(async (res) => {
        await refreshState();
        if (res.synced > 0) {
          toast.success(`${res.synced} cambio(s) sincronizado(s) automáticamente.`);
          if (onSynced) await onSynced();
        }
      });
    };
    const onOffline = () => {
      setOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      unsub();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshState, onSynced, toast]);

  const handleForceSync = async () => {
    if (!isBrowserOnline()) {
      setOnline(false);
      toast.info('Sin conexión a internet. Tus cambios siguen guardados localmente.');
      return;
    }

    setSyncing(true);
    try {
      const result = await syncOutbox();
      if (onSynced) {
        await onSynced();
      }
      await refreshState();

      if (result.offline) {
        toast.info('Sin conexión estable. Se reintentará al recuperar señal.');
      } else if (result.failed > 0) {
        toast.error(
          `Se sincronizaron ${result.synced} cambio(s), pero ${result.failed} fallaron: ${result.errors[0] || 'revise el detalle'}.`
        );
      } else if (result.synced > 0) {
        toast.success(`Sincronización completa (${result.synced} cambio(s) enviados).`);
      } else {
        toast.success('Datos sincronizados y actualizados.');
      }
    } catch {
      toast.error('No se pudo completar la sincronización.');
    } finally {
      setSyncing(false);
    }
  };

  const handleDiscardFailed = async (itemId: string) => {
    await removeOutboxItem(itemId);
    await refreshState();
    toast.info('Cambio fallido descartado de la cola local.');
  };

  const failedItems = pendingItems.filter((i) => Boolean(i.lastError));

  return (
    <div
      className={`rounded-[12px] border px-3.5 py-2.5 flex flex-col gap-2 ${
        !online
          ? 'bg-[#FDF4E3] border-[#E0A23A]/50 text-[#7A5413]'
          : pendingItems.length > 0
            ? 'bg-[#EEF6F5] border-[#0D6A66]/30 text-[#0D6A66]'
            : 'bg-white border-[#E9E6E0] text-[#3B4240]'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              !online
                ? 'bg-[#E0A23A]'
                : pendingItems.length > 0
                  ? 'bg-[#0D6A66] animate-pulse'
                  : 'bg-[#0D6A66]'
            }`}
          />
          <div className="text-[12.5px] leading-snug">
            <span className="font-semibold">
              {!online
                ? 'Modo sin conexión'
                : pendingItems.length > 0
                  ? `${pendingItems.length} cambio(s) pendiente(s) de sincronizar`
                  : 'Conectado'}
            </span>
            {!compact && (
              <span className="text-[11.5px] opacity-80 ml-2">
                Última sync: {formatSyncTime(lastSync)}
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleForceSync}
          disabled={syncing}
          className="px-3 py-1.5 rounded-[9px] text-[12px] font-semibold bg-[#0D6A66] text-white hover:bg-[#095451] disabled:opacity-60 cursor-pointer shrink-0 transition-colors"
        >
          {syncing ? 'Sincronizando...' : 'Forzar sincronización'}
        </button>
      </div>

      {failedItems.length > 0 && (
        <div className="border-t border-[#E0A23A]/30 pt-2 flex flex-col gap-1.5">
          {failedItems.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 text-[11.5px] text-[#8A2E1E]"
            >
              <span className="truncate">
                Error en <strong>{item.type}</strong>: {item.lastError}
              </span>
              <button
                type="button"
                onClick={() => handleDiscardFailed(item.id)}
                className="underline font-medium shrink-0 cursor-pointer"
              >
                Descartar
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
