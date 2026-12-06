const CACHE_NAME = "salon-gremio-v1";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/styles.css",
  "./assets/icon.svg",
  "./js/config.js",
  "./js/app.js",
  "./js/utils/dates.js",
  "./js/utils/ui.js",
  "./js/services/store.js",
  "./js/services/firebase-store.js",
  "./js/services/demo-store.js",
  "./js/views/public-view.js",
  "./js/views/admin-view.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Nunca cachear llamadas a Firebase, Google APIs o orígenes externos dinámicos
  if (url.origin !== self.location.origin) return;

  // Estrategia Network-First para garantizar que siempre vean la última versión
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request).then((cached) => cached || caches.match("./index.html")))
  );
});
