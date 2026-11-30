/* Twake Chat: the Flutter client served under /web/ registered a service
 * worker there, which outlives the switch to this app and may keep serving
 * its cache. The browser fetches this file at its next update check and
 * installs it in its place: it empties the caches of Flutter, unregisters,
 * then reloads the pages it controlled (D858). */

/**
 * @param {{ caches: CacheStorage, registration: ServiceWorkerRegistration, clients: Clients }} worker
 */
async function retireFlutterWorker(worker) {
  const names = await worker.caches.keys()
  await Promise.all(
    names
      .filter(name => name.startsWith('flutter-'))
      .map(name => worker.caches.delete(name))
  )
  await worker.registration.unregister()
  const pages = await worker.clients.matchAll({ type: 'window' })
  await Promise.all(pages.map(page => page.navigate(page.url)))
}

globalThis.retireFlutterWorker = retireFlutterWorker

// A spec loads this file outside any worker
if (typeof self !== 'undefined' && typeof self.skipWaiting === 'function') {
  self.addEventListener('install', () => self.skipWaiting())
  self.addEventListener('activate', event =>
    event.waitUntil(retireFlutterWorker(self))
  )
}
