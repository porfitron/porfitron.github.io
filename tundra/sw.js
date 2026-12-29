const CACHE = "tundra-shell-v123";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./hero3d.js",
  "./tundra-kit.js",
  "./t3-tundra.glb",
  "./t800-endoskeleton.glb",
  "./m2hb-pedestal.glb",
  "./t3-bed-decal.png",
  "./trd-off-road-decal.png",
  "./t3-grille-badge.png",
  "./toyota-grille-emblem.png",
  "./v8-grille-badge.png",
  "./vendor/three.module.min.js",
  "./vendor/three.core.min.js",
  "./vendor/loaders/GLTFLoader.js",
  "./vendor/loaders/DRACOLoader.js",
  "./vendor/draco/draco_decoder.js",
  "./vendor/draco/draco_decoder.wasm",
  "./vendor/draco/draco_wasm_wrapper.js",
  "./vendor/utils/BufferGeometryUtils.js",
  "./vendor/controls/OrbitControls.js",
  "./data/service-history.csv",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png"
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
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match("./index.html")))
  );
});
