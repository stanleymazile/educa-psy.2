/* ============================================================
   EDUCA-PSY — sw.js (Service Worker PWA)
   ============================================================ */

const CACHE_NAME = 'educapsy-v26';
const ASSETS_A_METTRE_EN_CACHE = [
  '/',
  '/index.html',
  '/article.html',
  '/articles.html',
  '/10-regles-pour-arreter-le-scroll-et-devenir-plus-productif.html',
  '/l-intelligence-artificielle-s-apprend-des-l-age-de-6-ans-en-chine.html',
  '/gta-6-psychologie.html',
  '/crises-en-haiti-depression-idees-suicidaires-reseaux-sociaux.html',
  '/haiti-medecins-et-psychologues-penurie-critique.html',
  '/emplois.html',
  '/education-numerique-bien-etre-ue-algorithmes-addictifs.html',
  '/ia-voix-depression.html',
  '/parole-par-la-pensee.html',
  '/tuteur-ia-harvard.html',
  '/cerveau-lavage-sommeil.html',
  '/rejoyn-application-depression.html',
  '/dissonance-cognitive.html',
  '/a-propos.html',
  '/stanley-mazile.html',
  '/contact.html',
  '/connexion.html',
  '/style.css',
  '/interface.js',
  '/logo.svg',
  '/logo.png',
  '/favicon.ico',
  '/favicon-48.png',
  '/icon-192.png',
  '/images/ue-algorithmes-addictifs.webp',
  '/images/ia-voix-depression.webp',
  '/images/parole-pensee-bci.webp',
  '/images/tuteur-ia-harvard.webp',
  '/images/cerveau-lavage-sommeil.webp',
  '/images/rejoyn-therapie-numerique.webp',
  '/images/arreter-scroll-productivite.webp',
  '/images/chine-ia-ecole-primaire.webp',
  '/images/gta6-lancement.webp',
  '/images/gta6-vice-city-miami.webp',
  '/images/gta6-manette-ps5.webp',
  '/images/haiti-depression-reseaux.webp',
  '/images/haiti-medecins-psychologues.webp',
  '/images/stanley-mazile.webp',
  '/manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(ASSETS_A_METTRE_EN_CACHE).catch((err) => {
        console.warn('[SW] Pré-mise en cache partielle :', err);
      });
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // On ignore les requêtes non-GET et les requêtes Firestore/Google APIs
  if (req.method !== 'GET' || req.url.includes('firestore.googleapis.com') || req.url.includes('google-analytics')) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseToCache);
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(req).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (req.mode === 'navigate') {
            return caches.match('/index.html');
          }
          return new Response('Contenu temporairement inaccessible hors-ligne.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
  );
});
