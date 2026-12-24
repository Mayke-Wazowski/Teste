/**
 * BINGO 75 V7 — Service Worker (Offline-First)
 * - Local (HTML/JS/CSS/SVG/JSON): rede primeiro com TIMEOUT de 3,5 s e fallback para o cache
 *   (Wi-Fi conectado mas sem Internet não trava mais o carregamento).
 * - SDK do Firebase (gstatic, versão fixa): cache primeiro; pré-cacheado na instalação.
 * - Nunca intercepta o tráfego em tempo real do Firebase (firebaseio.com / WebSocket).
 * - Só apaga caches antigos da MESMA versão (V6 e V7 podem coexistir na mesma pasta).
 */

const CACHE_PREFIX = 'bingo75-v7-';
const STATIC_CACHE = 'bingo75-v7-static-20261224a';
const SDK_CACHE = 'bingo75-v7-sdk-10.12.2';
const NETWORK_TIMEOUT_MS = 3500;

const LOCAL_ASSETS = [
  './',
  './index-V7.html',
  './controle-V7.html',
  './telao-V7.html',
  './desempate-V7.html',
  './config-V7.js',
  './manifest-V7.json',
  './icon-V7.svg'
];

const FIREBASE_SDK_URLS = [
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-database-compat.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const staticCache = await caches.open(STATIC_CACHE);
    await Promise.allSettled(
      LOCAL_ASSETS.map((url) =>
        staticCache.add(new Request(url, { cache: 'reload' })).catch(() => null)
      )
    );
    const sdkCache = await caches.open(SDK_CACHE);
    await Promise.allSettled(
      FIREBASE_SDK_URLS.map(async (url) => {
        const hit = await sdkCache.match(url);
        if (!hit) {
          const resp = await fetch(url, { mode: 'cors' });
          if (resp && resp.ok) await sdkCache.put(url, resp);
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== STATIC_CACHE && k !== SDK_CACHE)
        .map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

function isRealtimeTraffic(url) {
  const host = url.hostname;
  return (
    host.includes('firebaseio.com') ||
    host.includes('firebasedatabase.app') ||
    host.includes('googleapis.com') ||
    url.protocol === 'ws:' ||
    url.protocol === 'wss:'
  );
}

async function fetchWithTimeout(request, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function networkFirstWithTimeout(request) {
  const cache = await caches.open(STATIC_CACHE);
  try {
    const response = await fetchWithTimeout(request, NETWORK_TIMEOUT_MS);
    if (response && response.ok) {
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (_) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const fallback = await cache.match('./index-V7.html', { ignoreSearch: true });
      if (fallback) return fallback;
    }
    return new Response('Offline e sem cópia em cache.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}

async function cacheFirstSdk(request) {
  const cache = await caches.open(SDK_CACHE);
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response && response.ok) {
    cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  if (isRealtimeTraffic(url)) return;

  if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(cacheFirstSdk(req));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(networkFirstWithTimeout(req));
  }
});
