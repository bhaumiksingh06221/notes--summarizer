const CACHE_VERSION = "cognistudy-app-v4";
const SHELL_CACHE = `${CACHE_VERSION}-shell`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;

const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/dashboard.html",
  "/notes.html",
  "/flashcards.html",
  "/quiz.html",
  "/mindmap.html",
  "/library.html",
  "/profile.html",
  "/login.html",
  "/signup.html",
  "/help.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/css/base.css",
  "/css/main.css",
  "/css/components.css",
  "/css/auth.css",
  "/css/mindmap.css",
  "/css/light-theme.css",
  "/js/config.js",
  "/js/store.js",
  "/js/app.js",
  "/js/auth.js",
  "/js/dashboard.js",
  "/js/notes.js",
  "/js/flashcards.js",
  "/js/quiz.js",
  "/js/mindmap.js",
  "/js/library.js",
  "/js/profile.js"
  /* __VITE_ASSETS__ */
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      Promise.allSettled(
        APP_SHELL_URLS.map((url) =>
          cache.add(new Request(url, { cache: "reload" })).catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Never intercept API calls — let store.js handle offline caching & sync queue
  if (url.pathname.startsWith("/api/")) return;

  // Navigation requests: network-first with cached shell fallback
  if (request.mode === "navigate" || request.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const cleanPath = url.pathname.endsWith("/") ? `${url.pathname}index.html` : url.pathname;
          return (await caches.match(cleanPath)) || (await caches.match("/dashboard.html")) || (await caches.match("/index.html"));
        })
    );
    return;
  }

  // Static assets: stale-while-revalidate
  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached || Response.error());

      return cached || networkFetch;
    })
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
