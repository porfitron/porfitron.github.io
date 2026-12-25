const CACHE = "tundranator-shell-v6";
const ASSETS = [
  "./tundranator.html",
  "./tundranator.webmanifest",
  "./tundra-sprite.js",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./assets/tundranator.png",
  "../tundra/tundra-kit.js",
  "../tundra/t3-tundra.glb",
  "../tundra/t3-bed-decal.png",
  "../tundra/trd-off-road-decal.png",
  "../tundra/t3-grille-badge.png",
  "../tundra/toyota-grille-emblem.png",
  "../tundra/v8-grille-badge.png",
  "../tundra/vendor/three.module.min.js",
  "../tundra/vendor/three.core.min.js",
  "../tundra/vendor/loaders/GLTFLoader.js",
  "../tundra/vendor/loaders/DRACOLoader.js",
  "../tundra/vendor/draco/draco_decoder.js",
  "../tundra/vendor/draco/draco_decoder.wasm",
  "../tundra/vendor/draco/draco_wasm_wrapper.js",
  "../tundra/vendor/utils/BufferGeometryUtils.js"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(ASSETS.map((url) => cache.add(url).catch(() => {})))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  const isGameAsset =
    url.pathname.startsWith("/games/tundranator") ||
    url.pathname.startsWith("/games/icons/") ||
    url.pathname.startsWith("/games/assets/") ||
    url.pathname === "/games/tundra-sprite.js" ||
    url.pathname.startsWith("/tundra/");
  if (!isGameAsset) return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("./tundranator.html")))
  );
});
