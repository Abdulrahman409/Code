/*
 * Service worker for the phone intake form (Phase 6, NFR-06).
 *
 * It does two things, and nothing else:
 * - keeps the last copy of the /intake page, so the form opens with no
 *   network (network first; the saved copy only when the network fails);
 * - keeps the app's own script, style and font files from /_next/static,
 *   which never change once built (their names carry a content hash).
 *
 * No other page and no API answer is stored. Entries and the asset list are
 * kept by the page itself in IndexedDB (src/lib/intake/outbox.ts).
 */

const VERSION = "v1";
const PAGES = `intake-pages-${VERSION}`;
const STATIC = `intake-static-${VERSION}`;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("intake-") && name !== PAGES && name !== STATIC) {
          await caches.delete(name);
        }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate" && url.pathname === "/intake") {
    event.respondWith(intakePage(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(staticFile(request));
  }
});

async function intakePage(request) {
  const cache = await caches.open(PAGES);
  try {
    const response = await fetch(request);
    // Keep only a real page for a signed-in user, never a redirect to sign-in.
    if (response.ok && !response.redirected) {
      await cache.put("/intake", response.clone());
    }
    return response;
  } catch (err) {
    const saved = await cache.match("/intake");
    if (saved) return saved;
    throw err;
  }
}

async function staticFile(request) {
  const cache = await caches.open(STATIC);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await cache.put(request, response.clone());
  return response;
}
