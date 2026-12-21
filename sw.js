/* ============================================================
   EDUCA-PSY — sw.js (Service Worker PWA)
   ============================================================ */

const CACHE_NAME = 'educapsy-v27';
const MAX_DYNAMIC_ENTRIES = 120;

const ASSETS_A_METTRE_EN_CACHE = [
  '/',
  '/en/',
  '/es/',
  '/ht/',
  '/article.html',
  '/articles.html',
  '/10-regles-pour-arreter-le-scroll-et-devenir-plus-productif.html',
  '/6-habitudes-enfant-mieux-apprendre.html',
  '/6-reflexes-mieux-gerer-stress.html',
  '/bon-a-savoir-biais-cognitifs.html',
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
  '/abonnement.html',
  '/contact.html',
  '/connexion.html',
  '/politique-de-confidentialite.html',
  '/style.css',
  '/interface.js',
  '/ticker.js',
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
  '/images/education-01-couverture.webp',
  '/images/stress-couverture.webp',
  '/images/gta6-lancement.webp',
  '/images/gta6-vice-city-miami.webp',
  '/images/gta6-manette-ps5.webp',
  '/images/haiti-depression-reseaux.webp',
  '/images/haiti-medecins-psychologues.webp',
  '/images/stanley-mazile.webp',
  '/manifest.json'
];

const IGNORED_HOST_FRAGMENTS = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'firebasestorage.googleapis.com',
  'firebaseapp.com',
  'google-analytics',
  'googletagmanager.com',
  'gstatic.com',
  'formsubmit.co',
  'sibforms.com',
  'emailjs.com'
];

async function limiterTailleCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= MAX_DYNAMIC_ENTRIES) return;
  const precacheSet = new Set(ASSETS_A_METTRE_EN_CACHE);
  let surplus = keys.length - MAX_DYNAMIC_ENTRIES;
  for (const req of keys) {
    if (surplus <= 0) break;
    const pathname = new URL(req.url).pathname;
    if (!precacheSet.has(pathname)) {
      await cache.delete(req);
      surplus--;
    }
  }
}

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
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (_) {
    return;
  }

  // On ignore les origines externes / APIs Firebase & services tiers
  if (url.origin !== self.location.origin || IGNORED_HOST_FRAGMENTS.some((h) => url.hostname.includes(h))) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseToCache).then(() => limiterTailleCache(cache));
          });
        }
        return networkResponse;
      })
      .catch(() => {
        return caches.match(req).then((cachedResponse) => {
          if (cachedResponse) return cachedResponse;
          if (req.mode === 'navigate') {
            return caches.match('/');
          }
          return new Response('Contenu temporairement inaccessible hors-ligne.', {
            status: 503,
            headers: { 'Content-Type': 'text/plain; charset=utf-8' }
          });
        });
      })
  );
});
