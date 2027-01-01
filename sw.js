/* La fiecare publicare: crește V aici, ?v= și APPV în index.html și VER în app.js. */
/* Aplicația și harta deja văzută rămân disponibile fără internet. */
const V = 'app-11', T = 'harta-1', MAX = 4000;
const APP = ['./', 'index.html', 'app.js', 'drona.js', 'plan.js', 'kmz.js', 'citeste.js', 'view3d.js', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/leaflet.js', 'vendor/leaflet.css', 'vendor/proj4.js', 'icon.png', 'manifest.webmanifest'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(APP.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== T).map(x => caches.delete(x)))).then(() => self.clients.claim())));
let n = 0;
async function tile(r) {
  const c = await caches.open(T), h = await c.match(r.url); if (h) return h;
  const a = await fetch(r); if (a.ok) { await c.put(r.url, a.clone()).catch(() => { }); if (++n % 200 === 0) { const k = await c.keys(); for (const x of k.slice(0, Math.max(0, k.length - MAX))) await c.delete(x); } } return a;
}
async function app(r) { const c = await caches.open(V); try { const a = await fetch(r.url, { cache: 'no-cache', signal: AbortSignal.timeout(6000) }); if (a.ok) c.put(r, a.clone()); return a; } catch { return (await c.match(r)) || (await c.match(r, { ignoreSearch: true })) || (await c.match('index.html')); } }
async function fresh(r) { const c = await caches.open(T); try { const a = await fetch(r); if (a.ok) await c.put(r.url, a.clone()); return a; } catch { return (await c.match(r.url)) || Response.error(); } }
self.addEventListener('fetch', e => { const u = new URL(e.request.url); if (e.request.method !== 'GET') return; if (u.href === 'https://tiles.openfreemap.org/planet') e.respondWith(fresh(e.request)); else if (/tiles\.openfreemap|arcgisonline|tile\.openstreetmap|elevation-tiles-prod/.test(u.href)) e.respondWith(tile(e.request)); else if (u.origin === location.origin) e.respondWith(app(e.request)); });
