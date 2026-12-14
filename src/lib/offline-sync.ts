import { OrdenTrabajo, OTNota } from '@/types';

const DB_NAME = 'ordertrack_offline_v1';
const DB_VERSION = 1;
const STORE_LIST = 'ot_list';
const STORE_DETAILS = 'ot_details';
const STORE_OUTBOX = 'outbox';
const LAST_SYNC_KEY = 'ordertrack_last_sync_iso';

export interface CachedSeguridadItem {
  id: number;
  pregunta: string;
  requerido: boolean;
}

export interface CachedOtDetail {
  otId: number;
  ot: OrdenTrabajo;
  notas: OTNota[];
  seguridadItems: CachedSeguridadItem[];
  updatedAt: string;
}

export type OutboxActionType =
  | 'salida'
  | 'llegada'
  | 'nota'
  | 'foto'
  | 'seguridad'
  | 'checklist'
  | 'cerrar'
  | 'rechazar';

export interface OutboxItem {
  id: string;
  otId: number;
  type: OutboxActionType;
  payload: Record<string, unknown>;
  fileBlob?: Blob;
  fileName?: string;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
}

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
  offline: boolean;
  errors: string[];
}

type SyncListener = () => void;
const listeners = new Set<SyncListener>();

export function subscribeOfflineSync(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyListeners(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // ignore listener errors
    }
  }
}

export function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

export function isLikelyNetworkError(err: unknown): boolean {
  if (!isBrowserOnline()) return true;
  if (err instanceof TypeError) return true;
  if (err instanceof Error) {
    const msg = err.message.toLowerCase();
    return (
      msg.includes('failed to fetch') ||
      msg.includes('networkerror') ||
      msg.includes('network request failed') ||
      msg.includes('load failed') ||
      msg.includes('err_internet_disconnected')
    );
  }
  return false;
}

export function getLastSyncIso(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY);
  } catch {
    return null;
  }
}

function setLastSyncIso(iso: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_SYNC_KEY, iso);
  } catch {
    // ignore storage quota errors
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_LIST)) {
        db.createObjectStore(STORE_LIST, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(STORE_DETAILS)) {
        db.createObjectStore(STORE_DETAILS, { keyPath: 'otId' });
      }
      if (!db.objectStoreNames.contains(STORE_OUTBOX)) {
        const store = db.createObjectStore(STORE_OUTBOX, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T | null> {
  return openDb().then((db) => {
    if (!db) return null;
    return new Promise<T | null>((resolve) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = executor(store);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => resolve(null);
    });
  });
}

export async function cacheTecnicoOrdenes(ordenes: OrdenTrabajo[]): Promise<void> {
  const now = new Date().toISOString();
  await runTx(STORE_LIST, 'readwrite', (store) =>
    store.put({ key: 'assigned', ordenes, updatedAt: now })
  );
  setLastSyncIso(now);
  notifyListeners();
}

export async function getCachedTecnicoOrdenes(): Promise<{
  ordenes: OrdenTrabajo[];
  updatedAt: string;
} | null> {
  const record = await runTx<{ key: string; ordenes: OrdenTrabajo[]; updatedAt: string }>(
    STORE_LIST,
    'readonly',
    (store) => store.get('assigned')
  );
  if (!record || !Array.isArray(record.ordenes)) return null;
  return { ordenes: record.ordenes, updatedAt: record.updatedAt };
}

export async function cacheOtDetail(detail: Omit<CachedOtDetail, 'updatedAt'>): Promise<void> {
  const now = new Date().toISOString();
  await runTx(STORE_DETAILS, 'readwrite', (store) =>
    store.put({ ...detail, updatedAt: now })
  );
}

export async function getCachedOtDetail(otId: number): Promise<CachedOtDetail | null> {
  const record = await runTx<CachedOtDetail>(STORE_DETAILS, 'readonly', (store) =>
    store.get(otId)
  );
  return record ?? null;
}

export async function enqueueOutboxAction(
  input: Omit<OutboxItem, 'id' | 'createdAt' | 'attempts' | 'lastError'> & { id?: string }
): Promise<OutboxItem> {
  const item: OutboxItem = {
    id:
      input.id ??
      (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`),
    otId: input.otId,
    type: input.type,
    payload: input.payload,
    fileBlob: input.fileBlob,
    fileName: input.fileName,
    createdAt: new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
  await runTx(STORE_OUTBOX, 'readwrite', (store) => store.put(item));
  notifyListeners();
  return item;
}

export async function getOutboxItems(otId?: number): Promise<OutboxItem[]> {
  const all = await runTx<OutboxItem[]>(STORE_OUTBOX, 'readonly', (store) => store.getAll());
  const list = Array.isArray(all) ? all : [];
  const filtered = otId !== undefined ? list.filter((i) => i.otId === otId) : list;
  return filtered.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeOutboxItem(id: string): Promise<void> {
  await runTx(STORE_OUTBOX, 'readwrite', (store) => store.delete(id));
  notifyListeners();
}

async function updateOutboxItem(item: OutboxItem): Promise<void> {
  await runTx(STORE_OUTBOX, 'readwrite', (store) => store.put(item));
  notifyListeners();
}

export async function clearOfflineData(): Promise<void> {
  const db = await openDb();
  if (db) {
    await Promise.all([
      runTx(STORE_LIST, 'readwrite', (store) => store.clear()),
      runTx(STORE_DETAILS, 'readwrite', (store) => store.clear()),
      runTx(STORE_OUTBOX, 'readwrite', (store) => store.clear()),
    ]);
  }
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(LAST_SYNC_KEY);
    } catch {
      // ignore
    }
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHES' });
    }
  }
  notifyListeners();
}

let activeSyncPromise: Promise<SyncResult> | null = null;

async function executeOutboxItem(
  item: OutboxItem,
  resolvedPhotoRoutes: Map<string, string>
): Promise<{ ok: boolean; networkError?: boolean; errorMsg?: string }> {
  try {
    if (item.type === 'foto') {
      if (!item.fileBlob) {
        return { ok: false, errorMsg: 'Archivo de foto no disponible en caché local.' };
      }
      const fd = new FormData();
      fd.append('file', item.fileBlob, item.fileName || 'evidencia.jpg');
      const res = await fetch(`/api/tecnico/ordenes/${item.otId}/upload-foto`, {
        method: 'POST',
        body: fd,
        credentials: 'same-origin',
      });
      const json = (await res.json().catch(() => ({}))) as { ruta?: string; detail?: string; error?: string };
      if (!res.ok) {
        return { ok: false, errorMsg: json.detail || json.error || `HTTP ${res.status}` };
      }
      if (json.ruta) {
        resolvedPhotoRoutes.set(item.id, json.ruta);
      }
      return { ok: true };
    }

    let endpoint = '';
    const body: Record<string, unknown> = { ...item.payload };

    switch (item.type) {
      case 'salida':
        endpoint = `/api/tecnico/ordenes/${item.otId}/salida`;
        break;
      case 'llegada':
        endpoint = `/api/tecnico/ordenes/${item.otId}/llegada`;
        break;
      case 'nota':
        endpoint = `/api/ordenes/${item.otId}/notas`;
        break;
      case 'seguridad':
        endpoint = `/api/tecnico/ordenes/${item.otId}/seguridad`;
        break;
      case 'checklist':
        endpoint = `/api/tecnico/ordenes/${item.otId}/checklist`;
        break;
      case 'cerrar': {
        endpoint = `/api/tecnico/ordenes/${item.otId}/cerrar`;
        const pendingFotoId = typeof body._pendingFotoId === 'string' ? body._pendingFotoId : null;
        delete body._pendingFotoId;
        if (pendingFotoId && resolvedPhotoRoutes.has(pendingFotoId)) {
          body.firma_foto_evidencia = resolvedPhotoRoutes.get(pendingFotoId);
        }
        break;
      }
      case 'rechazar':
        endpoint = `/api/ordenes/${item.otId}/transicion`;
        break;
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { detail?: string; error?: string };
      return { ok: false, errorMsg: json.detail || json.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    if (isLikelyNetworkError(err)) {
      return { ok: false, networkError: true, errorMsg: 'Sin conexión a internet' };
    }
    return { ok: false, errorMsg: err instanceof Error ? err.message : 'Error de sincronización' };
  }
}

export function syncOutbox(): Promise<SyncResult> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async (): Promise<SyncResult> => {
    const items = await getOutboxItems();
    if (!isBrowserOnline()) {
      return { synced: 0, failed: 0, remaining: items.length, offline: true, errors: [] };
    }

    let synced = 0;
    let failed = 0;
    const errors: string[] = [];
    const resolvedPhotoRoutes = new Map<string, string>();
    const blockedOtIds = new Set<number>();

    for (const item of items) {
      if (blockedOtIds.has(item.otId)) continue;

      const result = await executeOutboxItem(item, resolvedPhotoRoutes);
      if (result.ok) {
        await removeOutboxItem(item.id);
        synced += 1;
      } else if (result.networkError) {
        return {
          synced,
          failed,
          remaining: (await getOutboxItems()).length,
          offline: true,
          errors,
        };
      } else {
        failed += 1;
        blockedOtIds.add(item.otId);
        const msg = result.errorMsg || 'Error al sincronizar';
        errors.push(msg);
        await updateOutboxItem({
          ...item,
          attempts: item.attempts + 1,
          lastError: msg,
        });
      }
    }

    const remaining = (await getOutboxItems()).length;
    if (remaining === 0) {
      setLastSyncIso(new Date().toISOString());
    }
    notifyListeners();
    return { synced, failed, remaining, offline: false, errors };
  })().finally(() => {
    activeSyncPromise = null;
  });

  return activeSyncPromise;
}
