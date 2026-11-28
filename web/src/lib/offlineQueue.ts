import { API_BASE_URL, getAuthHeaders } from './api';

interface QueuedSosItem {
  id: string;
  endpoint: string;
  headers: Record<string, string>;
  payload: unknown;
  createdAt: string;
}

const DB_NAME = 'kavach_offline_db';
const STORE_NAME = 'sos_queue';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineSos(clientRequestId: string, payload: unknown): Promise<void> {
  const db = await openDb();
  const item: QueuedSosItem = {
    id: clientRequestId,
    endpoint: `${API_BASE_URL}/sos/trigger`,
    headers: getAuthHeaders(),
    payload,
    createdAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  if ('serviceWorker' in navigator && 'SyncManager' in window) {
    try {
      const reg = await navigator.serviceWorker.ready;
      const syncReg = reg as ServiceWorkerRegistration & {
        sync?: { register: (tag: string) => Promise<void> };
      };
      await syncReg.sync?.register('kavach-sos-queue');
    } catch {
      // Online event listener in App also flushes the queue
    }
  }
}

export async function getQueuedSosCount(): Promise<number> {
  try {
    const db = await openDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export async function flushOfflineSosQueueFromClient(): Promise<number> {
  try {
    const db = await openDb();
    const items = await new Promise<QueuedSosItem[]>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result || []) as QueuedSosItem[]);
      req.onerror = () => resolve([]);
    });

    let synced = 0;
    for (const item of items) {
      try {
        const res = await fetch(item.endpoint, {
          method: 'POST',
          headers: item.headers,
          body: JSON.stringify(item.payload),
        });
        if (res.ok) {
          await new Promise<void>((resolve) => {
            const delTx = db.transaction(STORE_NAME, 'readwrite');
            delTx.objectStore(STORE_NAME).delete(item.id);
            delTx.oncomplete = () => resolve();
            delTx.onerror = () => resolve();
          });
          synced += 1;
        }
      } catch {
        // Still offline
      }
    }
    return synced;
  } catch {
    return 0;
  }
}
