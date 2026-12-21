# Educa-Psy

Site statique multilingue (**FR** à la racine, **EN** `/en/`, **ES** `/es/`, **HT** `/ht/`) consacré à l'éducation et à la psychologie, propulsé par HTML/CSS/JS natif et Firebase (Firestore, Auth, Storage).

## Structure principale
- Pages statiques FR à la racine (`index.html`, `articles.html`, `emplois.html`, articles individuels, pages utilitaires)
- Traductions : `en/`, `es/`, `ht/`
- Modules Firebase : `firebase-config.js`, `articles-firebase.js`, `emplois-firebase.js`, `admin-firebase.js`, `auth-firebase.js`, `contact-firebase.js`, `newsletter-firebase.js`, `abonnement-firebase.js`, `newsletter-shared.js`
- PWA : `manifest.json`, `sw.js`
- SEO : `sitemap.xml`, `news-sitemap.xml`, `rss.xml`, `robots.txt`, `scripts/generer-seo.mjs`
- Règles de sécurité Firebase : `firestore.rules`, `storage.rules` (ignorées lors du déploiement web)

## Développement local
```bash
npm install
npm run dev
```

Pour régénérer les fichiers SEO :
```bash
npm run seo
```

## Double déploiement automatique (branche `main`)
1. **Firebase Hosting** : `.github/workflows/deploy.yml` (configuration et en-têtes dans `firebase.json`)
2. **GitHub Pages** : `.github/workflows/static.yml` (ne publie que les fichiers publics via `_site/`, en excluant `scripts/`, `*.rules`, `package.json`, `firebase.json`, etc.)

## Règles de sécurité Firebase
Relisez puis déployez manuellement les règles versionnées si nécessaire :
```bash
firebase deploy --only firestore:rules,storage
```

> **Note confidentialité** : les scripts newsletter (`newsletter-firebase.js` et `abonnement-firebase.js`) vérifient encore l'existence d'un document par e-mail côté client. À terme, il est recommandé de déplacer l'inscription/désinscription derrière une Cloud Function avec lien de confirmation signé afin de supprimer `get`/`update` publics sur `newsletter`.

> **SEO / Indexation** : si le site est publié simultanément sur Firebase Hosting (`educa-psy.web.app`) et GitHub Pages, pensez à conserver les balises `rel="canonical"` pointant vers le domaine principal pour éviter tout contenu dupliqué dans Google.
