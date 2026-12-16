/* Viva Surdo — service worker (funcionar sem rede + poupança de megas)

   Guarda neste aparelho: a página, o estilo, o glossário e o rig das mãos.
   O motor 3D e o modelo GLB (modelo-3d-v2) são guardados sob demanda quando
   usados e mantêm-se entre actualizações para não gastar megas repetidos. */

const VERSAO = 'vs147';
const CASULO = 'casulo-' + VERSAO;
const CACHE_MODELO = 'modelo-3d-v5';

const FICHEIROS = [
  './',
  './index.html',
  './styles.css?v=' + VERSAO,
  './referencias.js?v=' + VERSAO,
  './dados.js?v=' + VERSAO,
  './lga.js?v=' + VERSAO,
  './lga-3d.js?v=' + VERSAO,
  './maos.js?v=' + VERSAO,
  './aoVivo.js?v=' + VERSAO,
  './cursos.js?v=' + VERSAO,
  './video.js?v=' + VERSAO,
  './app.js?v=' + VERSAO,
  './manifest.webmanifest',
  './favicon.ico',
  './assets/logo-mark.png',
  './assets/logo-emblem.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon-maskable-512.png',
];

self.addEventListener('install', ev => {
  ev.waitUntil((async () => {
    const c = await caches.open(CASULO);
    await Promise.all(FICHEIROS.map(async f => {
      try {
        const res = await fetch(f, { cache: 'reload' });
        if (res && res.ok) await c.put(f, res);
      } catch (e) { /* um ficheiro em falta não chumba a instalação */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', ev => {
  ev.waitUntil((async () => {
    for (const nome of await caches.keys()) {
      if (nome !== CASULO && nome !== CACHE_MODELO) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (req.mode === 'navigate') {
    ev.respondWith((async () => {
      try {
        const res = await fetch(req);
        try {
          const c = await caches.open(CASULO);
          await c.put('./index.html', res.clone());
          await c.put('./', res.clone());
        } catch (e) { /* ok */ }
        return res;
      } catch (e) {
        const c = await caches.open(CASULO);
        return (await c.match('./index.html')) || (await c.match('./')) || Response.error();
      }
    })());
    return;
  }

  if (url.origin === self.location.origin) {
    if (/\.glb$/i.test(url.pathname)) {
      ev.respondWith((async () => {
        const cm = await caches.open(CACHE_MODELO);
        const guardado = await cm.match(url.pathname);
        if (guardado) return guardado;
        const res = await fetch(req);
        if (res && res.ok) {
          try { await cm.put(url.pathname, res.clone()); } catch (e) { /* cache cheio */ }
        }
        return res;
      })());
      return;
    }

    ev.respondWith((async () => {
      const c = await caches.open(CASULO);
      const guardado = await c.match(req);
      if (guardado) return guardado;
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          try { await c.put(req, res.clone()); } catch (e) { /* cache cheio */ }
        }
        return res;
      } catch (e) {
        return Response.error();
      }
    })());
  }
});
