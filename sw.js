// v22: descarta o cache da v21, que guardou páginas no lugar de fotos durante o
// loop de redirecionamento do domínio (30/10/2026).
const CACHE_NAME = 'valverds-cache-v23';

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(
      keys.map((k) => {
        if (k !== CACHE_NAME) return caches.delete(k);
      })
    )).then(() => self.clients.claim())
  );
});

// Estrategia Network-First: atualizacoes no GitHub aparecem ao abrir ou recarregar o site.
// O cache do service worker so e usado quando a rede falha (modo offline).
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // so arquivos do proprio site

  // Tudo revalida com o servidor (ETag), ignorando o cache HTTP do navegador:
  // páginas aparecem atualizadas na hora, e um redirecionamento antigo guardado
  // pelo navegador não continua trocando uma foto por outra coisa.
  const network = fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' });

  e.respondWith(
    network
      .then((res) => {
        // Só guarda resposta direta: se veio de redirecionamento, pode ser outra página
        if (res && res.status === 200 && !res.redirected) {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, resClone));
        }
        return res;
      })
      .catch(() => caches.match(req))
  );
});

// Notificações push da equipe (novo agendamento / cancelamento).
// Chegam mesmo com o site fechado: acendem a tela, tocam o som e vibram o aparelho.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; }
  catch (err) { data = { body: event.data ? event.data.text() : '' }; }
  const title = data.title || "Valverd's BarberShop";
  const options = {
    body: data.body || 'Você tem uma nova atualização na agenda.',
    icon: 'logo_valverds_clean.png',
    badge: 'logo_valverds_clean.png',
    tag: data.tag || 'valverds-aviso',
    renotify: true,
    requireInteraction: true,
    silent: false,
    vibrate: [400, 150, 400, 150, 600],
    timestamp: Date.now(),
    data: { url: data.url || './?painel=1' }
  };
  event.waitUntil((async () => {
    await self.registration.showNotification(title, options);
    // Se o painel estiver aberto em alguma aba, ela toca o alerta sonoro também
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    list.forEach((c) => c.postMessage({ type: 'valverds-push', title, body: options.body }));
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || './', self.registration.scope).href;
  event.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.startsWith(self.registration.scope) && 'focus' in c) {
        c.postMessage({ type: 'valverds-open-panel' });
        return c.focus();
      }
    }
    return self.clients.openWindow(target);
  })());
});

// Se o navegador trocar a inscrição sozinho, avisa a página para registrar de novo
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => list.forEach((c) => c.postMessage({ type: 'valverds-push-resubscribe' }))));
});