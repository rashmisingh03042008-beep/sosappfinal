const CACHE_NAME = 'kavach-shell-v1';
const SHELL_ASSETS = ['/', '/index.html', '/manifest.json', '/icon.svg'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.hostname === 'localhost' || url.hostname === '127.0.0.1') {
    return;
  }
  // Skip API calls and external tile servers from shell precache interference
  if (
    url.pathname.startsWith('/sos') ||
    url.pathname.startsWith('/sessions') ||
    url.pathname.startsWith('/safewalk') ||
    url.pathname.startsWith('/track/') && url.origin !== self.location.origin
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', clone));
          return response;
        })
        .catch(() => caches.match('/index.html')),
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return response;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
  }
});

// Background Sync for queued offline SOS payloads
self.addEventListener('sync', (event) => {
  if (event.tag === 'kavach-sos-queue') {
    event.waitUntil(flushOfflineSosQueue());
  }
});

async function flushOfflineSosQueue() {
  const db = await openQueueDb();
  const tx = db.transaction('sos_queue', 'readonly');
  const items = await idbGetAll(tx.objectStore('sos_queue'));

  for (const item of items) {
    try {
      const res = await fetch(item.endpoint, {
        method: 'POST',
        headers: item.headers,
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        const delTx = db.transaction('sos_queue', 'readwrite');
        await idbDelete(delTx.objectStore('sos_queue'), item.id);
        const clients = await self.clients.matchAll({ type: 'window' });
        for (const client of clients) {
          client.postMessage({ type: 'SOS_SYNCED', id: item.id });
        }
      }
    } catch {
      // Keep in queue for next sync attempt
    }
  }
}

function openQueueDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('kavach_offline_db', 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('sos_queue')) {
        db.createObjectStore('sos_queue', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function idbGetAll(store) {
  return new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function idbDelete(store, key) {
  return new Promise((resolve, reject) => {
    const req = store.delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
