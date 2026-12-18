// Compras por Mercado - service worker
// Guarda a página no aparelho para abrir rápido e funcionar sem internet.
// A lista e o histórico ficam no navegador (localStorage), não aqui.
const CACHE = "despensa-v5.7";
const ARQUIVOS = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg", "./premium.html", "./promo.html", "./icon-192.png", "./icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ARQUIVOS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((chaves) => Promise.all(chaves.filter((c) => c !== CACHE).map((c) => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  event.respondWith(
    fetch(event.request)
      .then((resposta) => {
        const copia = resposta.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copia));
        return resposta;
      })
      .catch(() => caches.match(event.request).then((r) => r || caches.match("./index.html")))
  );
});

self.addEventListener('fetch', function (event) {
  const url = new URL(event.request.url);
  if (event.request.method === 'POST' && url.pathname.endsWith('/compartilhar')) {
    event.respondWith((async function () {
      const form = await event.request.formData();
      const cache = await caches.open('despensa-compartilhado');
      const files = form.getAll('imagens').filter(function (f) { return f && f.size; });
      for (let i = 0; i < files.length; i++) {
        await cache.put('/compartilhado/' + i, new Response(files[i], { headers: { 'Content-Type': files[i].type || 'image/jpeg' } }));
      }
      const meta = { title: form.get('title') || '', text: form.get('text') || '', url: form.get('url') || '', quantidade: files.length };
      await cache.put('/compartilhado/meta', new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
      return Response.redirect('./?compartilhado=1', 303);
    })());
  }
});
