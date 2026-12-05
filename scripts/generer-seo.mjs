#!/usr/bin/env node
/*
 * Générateur SEO Educa-Psy (scripts/generer-seo.mjs)
 * ---------------------------------------------------------------
 * Produit, à partir des données du site (Firestore + données locales
 * encore présentes dans articles-firebase.js / emplois-firebase.js) :
 *   - les pages statiques FR des articles qui n'en ont pas encore ;
 *   - les variantes /en/, /ht/, /es/ des articles, des fiches Rubriques
 *     et des pages listes (accueil, articles, emplois), avec contenu
 *     traduit, canonical propre à chaque langue et balises hreflang ;
 *   - l'injection des balises hreflang dans les pages FR existantes ;
 *   - le pré-rendu des cartes d'articles/fiches dans les pages listes ;
 *   - un sitemap.xml régénéré avec les alternates xhtml:link.
 *
 * Le rendu du corps d'article reproduit fidèlement les fonctions
 * rendreContenuArticle / formaterEnrichissementsEnLigne / parserSources
 * de articles-firebase.js, et les cartes celles de carteArticleHTML /
 * carteEmploiHTML, pour que le HTML statique corresponde à ce que
 * l'application affiche.
 *
 * Usage : node scripts/generer-seo.mjs [--racine <dossier-du-site>]
 * Sans --racine, la racine est le dossier parent du script.
 * À relancer après chaque publication d'article/fiche dans l'admin.
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const args = process.argv.slice(2);
const idxRacine = args.indexOf("--racine");
const RACINE = idxRacine >= 0 ? args[idxRacine + 1] : join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://educa-psy.web.app";
const LANGUES = ["fr", "en", "ht", "es"];
const LOCALES = { fr: "fr-FR", en: "en-GB", ht: "ht-HT", es: "es-ES" };
const OG_LOCALES = { fr: "fr_FR", en: "en_US", ht: "ht_HT", es: "es_ES" };
const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

const fichiersEcrits = [];
function ecrire(cheminRelatif, contenu) {
  const abs = join(RACINE, cheminRelatif);
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, contenu, "utf-8");
  fichiersEcrits.push(cheminRelatif);
}
function lire(cheminRelatif) {
  return readFileSync(join(RACINE, cheminRelatif), "utf-8");
}
function existe(cheminRelatif) {
  return existsSync(join(RACINE, cheminRelatif));
}

/* ---------------- Utilitaires (miroirs du site) ---------------- */
function retirerAccents(texte) {
  return String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function slugify(texte) {
  return retirerAccents(String(texte || "").toLowerCase()).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}
function slugifyCategorie(categorie) {
  const norm = retirerAccents((categorie || "").toLowerCase()).trim();
  if (norm === "education") return "education";
  if (norm === "psychologie") return "psychologie";
  return slugify(categorie);
}
function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}
function champ(obj, nom, langue) {
  if (!obj) return "";
  if (!langue || langue === "fr") return obj[nom] || "";
  return obj[`${nom}_${langue}`] || obj[nom] || "";
}
function cleTitre(t) {
  return retirerAccents(String(t || "").toLowerCase()).replace(/\s+/g, " ").trim();
}
function dateISO(valeur) {
  if (!valeur) return "";
  const d = new Date(valeur);
  if (isNaN(d.getTime())) return "";
  return d.toISOString();
}
function formaterDate(valeur, langue) {
  const iso = dateISO(valeur);
  if (!iso) return "";
  const d = new Date(iso);
  if (langue === "fr") return `${d.getUTCDate()} ${MOIS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  try {
    return new Intl.DateTimeFormat(LOCALES[langue] || "fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  } catch {
    return `${d.getUTCDate()} ${MOIS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  }
}
function tempsLectureMinutes(contenu) {
  if (!contenu || !contenu.length) return 1;
  const texte = contenu.filter(b => typeof b === "string")
    .map(b => b.replace(/!\[[^\]]*\]\([^)]+\)/g, " ").replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/<[^>]+>/g, " "))
    .join(" ").trim();
  if (!texte) return 1;
  return Math.max(1, Math.ceil(texte.split(/\s+/).filter(Boolean).length / 200));
}
function absolutiserImage(url) {
  if (!url) return "";
  if (/^https?:\/\//i.test(url) || url.startsWith("/")) return url;
  return "/" + url.replace(/^\.\//, "");
}
function obtenirImageArticle(article) {
  if (article && article.image && typeof article.image === "string" && article.image.trim()) return article.image.trim();
  const titre = ((article && article.titre) || "").toLowerCase();
  if (titre.includes("fanm") || titre.includes("genre") || titre.includes("violence") || titre.includes("femme") || titre.includes("grand-goave")) return "images/Fanm.webp";
  if (titre.includes("gpt") || titre.includes("astra") || titre.includes("ia") || titre.includes("intelligence artificielle")) return "images/image2.webp";
  if (titre.includes("kenscoff") || titre.includes("crise") || titre.includes("massacre") || titre.includes("etat")) return "images/Droit.webp";
  if (titre.includes("rentree") || titre.includes("scolaire") || titre.includes("ecole")) return "images/Ecole.webp";
  const slug = slugifyCategorie((article && article.categorie) || "");
  if (slug === "education") return "images/Ecole.webp";
  return "images/image2.webp";
}

const DIMENSIONS_IMAGES_CONNUES = {
  "09685jfPoblacion_Schools_Floods_Children_Highway_Moncada_Tarlacfvf_33.JPG": [1280, 960],
  "Defense.gov_photo_essay_110616-D-BC253-012.jpg": [1280, 853],
  "Haiti_Relief_efforts_DVIDS241099.jpg": [1280, 852],
  "Having_a_laugh_on_the_trail_(53450801837).jpg": [1280, 853],
  "People_walking_on_a_street_in_Copenhagen.jpg": [1280, 720],
  "Primary_Laos.jpg": [1280, 960],
  "White_House_wearing_AIDS_red_ribbon_on_2021_World_AIDS_Day.jpg": [1280, 853],
  "/images/Ecole.webp": [1280, 853],
  "/images/baillement-contagieux.webp": [1280, 853],
  "/images/biais-psychologiques-couverture.webp": [1280, 853],
  "/images/cerveau-lavage-sommeil.webp": [1280, 714],
  "/images/changer-habitude.webp": [1280, 853],
  "/images/devoirs-ecole.webp": [1280, 961],
  "/images/education1.webp": [1280, 804],
  "/images/education2.webp": [1280, 738],
  "/images/education4.webp": [1280, 853],
  "/images/gta6-lancement.webp": [1280, 853],
  "/images/haiti-depression-reseaux.webp": [1280, 720],
  "/images/haiti-medecins-psychologues.webp": [1280, 720],
  "/images/ia-voix-depression.webp": [1280, 714],
  "/images/image2.webp": [1080, 1080],
  "/images/parole-pensee-bci.webp": [1280, 714],
  "/images/rejoyn-therapie-numerique.webp": [1280, 714],
  "/images/sommeil-memoire.webp": [1280, 853],
  "/images/stress-energie.webp": [1280, 853],
  "/images/tuteur-ia-harvard.webp": [1280, 714]
};

function dimensionsImageArticle(article, imageAbs) {
  if (article && article.imageWidth && article.imageHeight) {
    return { width: Number(article.imageWidth), height: Number(article.imageHeight) };
  }
  if (imageAbs) {
    if (DIMENSIONS_IMAGES_CONNUES[imageAbs]) {
      const [w, h] = DIMENSIONS_IMAGES_CONNUES[imageAbs];
      return { width: w, height: h };
    }
    for (const [cle, [w, h]] of Object.entries(DIMENSIONS_IMAGES_CONNUES)) {
      if (imageAbs.includes(cle)) return { width: w, height: h };
    }
  }
  return { width: Number((article && article.imageWidth) || 1280), height: Number((article && article.imageHeight) || 720) };
}

function motsClesArticle(article, langue) {
  const local = champ(article, "motsCles", langue);
  if (local) return local;
  const titre = champ(article, "titre", langue);
  const cat = article.categorie === "Éducation"
    ? texteUI(langue, "nav_education", article.categorie)
    : article.categorie === "Psychologie"
      ? texteUI(langue, "nav_psychologie", article.categorie)
      : (article.categorie || "");
  const motsTitre = String(titre || "")
    .replace(/[«»"'’(),.:;!?—–-]/g, " ")
    .split(/\s+/)
    .filter(m => m.length >= 4)
    .slice(0, 6);
  const liste = [cat, ...motsTitre, "Educa-Psy"].filter(Boolean);
  return [...new Set(liste)].join(", ");
}

/* --------- Extraction d'un tableau littéral dans un fichier JS --------- */
function extraireLitteral(source, nomVariable) {
  const decl = source.indexOf(`const ${nomVariable}`);
  if (decl < 0) return null;
  const egal = source.indexOf("=", decl);
  const debut = source.indexOf("[", egal);
  if (debut < 0) return null;
  let profondeur = 0, i = debut, chaine = null, echappe = false, commentaire = null;
  for (; i < source.length; i++) {
    const c = source[i], suiv = source[i + 1] || "";
    if (commentaire === "//") { if (c === "\n") commentaire = null; continue; }
    if (commentaire === "/*") { if (c === "*" && suiv === "/") { commentaire = null; i++; } continue; }
    if (chaine) {
      if (echappe) { echappe = false; continue; }
      if (c === "\\") { echappe = true; continue; }
      if (c === chaine) chaine = null;
      continue;
    }
    if (c === "/" && suiv === "/") { commentaire = "//"; continue; }
    if (c === "/" && suiv === "*") { commentaire = "/*"; continue; }
    if (c === '"' || c === "'" || c === "`") { chaine = c; continue; }
    if (c === "[") profondeur++;
    else if (c === "]") { profondeur--; if (profondeur === 0) { i++; break; } }
  }
  const litteral = source.slice(debut, i);
  try {
    return vm.runInNewContext("(" + litteral + ")", Object.create(null), { timeout: 2000 });
  } catch (e) {
    console.warn(`Extraction impossible pour ${nomVariable} : ${e.message}`);
    return null;
  }
}
function extraireObjet(source, nomVariable) {
  const decl = source.indexOf(`const ${nomVariable}`);
  if (decl < 0) return null;
  const egal = source.indexOf("=", decl);
  const debut = source.indexOf("{", egal);
  if (debut < 0) return null;
  let profondeur = 0, i = debut, chaine = null, echappe = false, commentaire = null;
  for (; i < source.length; i++) {
    const c = source[i], suiv = source[i + 1] || "";
    if (commentaire === "//") { if (c === "\n") commentaire = null; continue; }
    if (commentaire === "/*") { if (c === "*" && suiv === "/") { commentaire = null; i++; } continue; }
    if (chaine) {
      if (echappe) { echappe = false; continue; }
      if (c === "\\") { echappe = true; continue; }
      if (c === chaine) chaine = null;
      continue;
    }
    if (c === "/" && suiv === "/") { commentaire = "//"; continue; }
    if (c === "/" && suiv === "*") { commentaire = "/*"; continue; }
    if (c === '"' || c === "'" || c === "`") { chaine = c; continue; }
    if (c === "{") profondeur++;
    else if (c === "}") { profondeur--; if (profondeur === 0) { i++; break; } }
  }
  try {
    return vm.runInNewContext("(" + source.slice(debut, i) + ")", Object.create(null), { timeout: 2000 });
  } catch (e) {
    console.warn(`Extraction objet impossible pour ${nomVariable} : ${e.message}`);
    return null;
  }
}

/* ---------------- Chargement Firestore (lecture publique) ---------------- */
function parserDocFirestore(doc) {
  if (!doc || !doc.fields) return null;
  const data = { id: doc.name ? doc.name.split("/").pop() : "" };
  for (const [cle, val] of Object.entries(doc.fields)) {
    if (val.stringValue !== undefined) data[cle] = val.stringValue;
    else if (val.booleanValue !== undefined) data[cle] = val.booleanValue;
    else if (val.integerValue !== undefined) data[cle] = parseInt(val.integerValue, 10);
    else if (val.doubleValue !== undefined) data[cle] = parseFloat(val.doubleValue);
    else if (val.timestampValue !== undefined) data[cle] = val.timestampValue;
    else if (val.arrayValue !== undefined) data[cle] = (val.arrayValue.values || []).map(v => v.stringValue ?? v.integerValue ?? v);
    else if (val.nullValue !== undefined) data[cle] = null;
  }
  return data;
}
async function chargerCollection(nom) {
  try {
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/educa-psy/databases/(default)/documents/${nom}?pageSize=100`);
    if (!res.ok) { console.warn(`Firestore ${nom} : HTTP ${res.status}`); return []; }
    const json = await res.json();
    return (json.documents || []).map(parserDocFirestore).filter(Boolean);
  } catch (e) {
    console.warn(`Firestore ${nom} : ${e.message}`);
    return [];
  }
}
function normaliserContenu(a) {
  if (typeof a.contenu === "string") a.contenu = a.contenu.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  for (const l of ["en", "ht", "es"]) {
    const cle = `contenu_${l}`;
    if (typeof a[cle] === "string") a[cle] = a[cle].split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  }
  return a;
}

/* ---- Rendu du corps d'article : copie fidèle de articles-firebase.js ---- */
function formaterEnrichissementsEnLigne(texte) {
  if (!texte) return "";
  const jetons = [];
  const proteger = (html) => {
    const cle = `@@EDUCAPSY_JETON_${jetons.length}@@`;
    jetons.push(html);
    return cle;
  };
  let resultat = texte
    .replace(/!\[([^\]]*)\]\(((?:https?:\/\/|images\/|\.?\/)[^\s)]+)\)/g, (_, alt, url) => {
      const estSvg = /\.svg(?:[?#].*)?$/i.test(url);
      const figCls = estSvg ? "article-inline-figure article-svg-figure" : "article-inline-figure";
      const imgCls = estSvg ? "article-inline-image article-inline-svg" : "article-inline-image";
      const legende = !estSvg && alt ? `<figcaption class="article-inline-caption">${alt}</figcaption>` : "";
      return proteger(`<figure class="${figCls}"><img src="${url}" alt="${alt}" loading="lazy" class="${imgCls}" onerror="this.onerror=null;this.src='images/logo.webp'">${legende}</figure>`);
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
      proteger(`<a href="${url}" target="_blank" rel="noopener" class="article-link">${label} <span class="ext-icon" aria-hidden="true">↗</span></a>`)
    )
    .replace(/\*\*\s*([^*]+?)\s*\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\*])\*([^\*\n]+?)\*(?!\*)/g, "$1<em>$2</em>")
    .replace(/==([^=]+)==/g, '<mark class="article-highlight">$1</mark>');
  jetons.forEach((html, i) => {
    resultat = resultat.replace(`@@EDUCAPSY_JETON_${i}@@`, () => html);
  });
  return resultat;
}
function parserSources(texte) {
  if (!texte) return null;
  const estSources = (
    texte.includes("Sources et liens utiles") ||
    texte.includes("**Sources :**") ||
    texte.startsWith("Sources :")
  );
  if (!estSources) return null;
  const regexLiens = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const liens = [];
  let m;
  while ((m = regexLiens.exec(texte)) !== null) liens.push({ titre: m[1], url: m[2] });
  const regexNumerote = /\[(\d+)\]\s*([^\[]+)/g;
  const numerotes = [];
  let n;
  while ((n = regexNumerote.exec(texte)) !== null) numerotes.push({ num: n[1], texte: n[2].trim() });
  const iconeLien = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
  const iconeLivre = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg>`;
  if (liens.length > 0) {
    const itemsHtml = liens.map(l =>
      `<li><a href="${l.url}" target="_blank" rel="noopener" class="source-link"><span class="source-icon">↗</span><span class="source-text">${l.titre}</span></a></li>`
    ).join("");
    return `
      <div class="article-sources-box">
        <div class="sources-header">
          ${iconeLien}
          <h3 class="sources-title">Sources et liens utiles</h3>
        </div>
        <ul class="article-sources-links">${itemsHtml}</ul>
      </div>`;
  }
  if (numerotes.length > 0) {
    const itemsHtml = numerotes.map(item =>
      `<li><span class="source-num">[${item.num}]</span> <span class="source-text">${formaterEnrichissementsEnLigne(item.texte)}</span></li>`
    ).join("");
    return `
      <div class="article-sources-box">
        <div class="sources-header">
          ${iconeLivre}
          <h3 class="sources-title">Sources et références documentaires</h3>
        </div>
        <ol class="article-sources-numbered">${itemsHtml}</ol>
      </div>`;
  }
  return null;
}
function rendreContenuArticle(contenu) {
  if (!contenu || !contenu.length) return "<p><em>Cet article n'a pas encore de contenu.</em></p>";
  const blocs = [];
  let bufferListe = [];
  function viderListe() {
    if (bufferListe.length) {
      const lis = bufferListe.map(item => `<li>${formaterEnrichissementsEnLigne(item)}</li>`).join("");
      blocs.push(`<ul class="article-list">${lis}</ul>`);
      bufferListe = [];
    }
  }
  for (let i = 0; i < contenu.length; i++) {
    const brut = contenu[i];
    if (typeof brut !== "string") continue;
    let t = brut.trim();
    if (!t) continue;
    if (/^\*\*\s+\*\*/.test(t)) {
      t = "* **" + t.replace(/^\*\*\s+\*\*/, "");
    } else if (/^\*\*\*\s+/.test(t)) {
      t = "* **" + t.replace(/^\*\*\*\s+/, "");
    }
    if (t.startsWith("!carousel")) { viderListe(); blocs.push(`<p>${formaterEnrichissementsEnLigne(t)}</p>`); continue; }
    if (t.startsWith("![youtube](")) {
      viderListe();
      const match = t.match(/!\[youtube\]\((https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([^\s)]+))\)/);
      if (match && match[2]) {
        const cleanId = match[2].split("?")[0].split("&")[0];
        blocs.push(`<div class="video-container"><iframe src="https://www.youtube-nocookie.com/embed/${cleanId}" title="Vidéo YouTube" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`);
      }
      continue;
    }
    const imageSeuleMatch = t.match(/^!\[([^\]]*)\]\(((?:https?:\/\/|images\/|\.?\/)[^\s)]+)\)$/);
    if (imageSeuleMatch) {
      viderListe();
      const alt = imageSeuleMatch[1] || "";
      const url = imageSeuleMatch[2];
      const estSvg = /\.svg(?:[?#].*)?$/i.test(url);
      const figCls = estSvg ? "article-inline-figure article-svg-figure" : "article-inline-figure";
      const imgCls = estSvg ? "article-inline-image article-inline-svg" : "article-inline-image";
      const legende = !estSvg && alt ? `<figcaption class="article-inline-caption">${alt}</figcaption>` : "";
      blocs.push(`<figure class="${figCls}"><img src="${url}" alt="${alt}" loading="lazy" class="${imgCls}" onerror="this.onerror=null;this.src='images/logo.webp'">${legende}</figure>`);
      continue;
    }
    const sourcesHtml = parserSources(t);
    if (sourcesHtml) { viderListe(); blocs.push(sourcesHtml); continue; }
    if (t.startsWith("## ")) {
      viderListe();
      blocs.push(`<h2 class="article-subtitle">${t.replace(/^##\s*/, "").trim()}</h2>`);
      continue;
    }
    if (t.startsWith("### ")) {
      viderListe();
      blocs.push(`<h3 class="article-subtitle-h3">${t.replace(/^###\s*/, "").trim()}</h3>`);
      continue;
    }
    if (t.startsWith("> ")) {
      viderListe();
      blocs.push(`<blockquote class="article-quote">${formaterEnrichissementsEnLigne(t.replace(/^>\s*/, "").trim())}</blockquote>`);
      continue;
    }
    if (t.startsWith("* ") || t.startsWith("- ") || t.startsWith("• ")) {
      t.split("\n").forEach(l => {
        const itemPropre = l.replace(/^[\*\-\•]\s+/, "").trim();
        if (itemPropre) bufferListe.push(itemPropre);
      });
      continue;
    }
    viderListe();
    blocs.push(`<p>${formaterEnrichissementsEnLigne(t)}</p>`);
  }
  viderListe();
  return blocs.join("\n");
}

/* ---------------- Cartes (miroirs de carteArticleHTML / carteEmploiHTML) ---------------- */
function carteArticleHTML(article, featured, langue) {
  const slug = slugifyCategorie(article.categorie || "");
  const titre = champ(article, "titre", langue);
  const resume = champ(article, "resume", langue);
  const hrefArticle = article._page;
  const imageUrl = absolutiserImage(obtenirImageArticle(article));
  const estImageSvg = /\.svg(?:[?#].*)?$/i.test(imageUrl || "");
  const imgLoading = featured ? `fetchpriority="high" decoding="sync"` : `loading="lazy" decoding="async"`;
  const image = imageUrl ? `
    <a href="${hrefArticle}" class="article-card-media${estImageSvg ? " article-card-media--svg" : ""}" aria-label="${esc(titre)}">
      <img class="article-card-image" src="${esc(imageUrl)}" alt="${esc(titre)}" ${imgLoading} width="1280" height="720" onerror="this.onerror=null;this.src='${langue === "fr" ? "images/logo.webp" : "/images/logo.webp"}'">
    </a>` : "";
  const catLabel = article.categorie === "Éducation" ? texteUI(langue, "nav_education", article.categorie) : article.categorie === "Psychologie" ? texteUI(langue, "nav_psychologie", article.categorie) : (article.categorie || "");
  const lireArticle = langue === "fr" ? "Lire l'article →" : texteUI(langue, "lire_la_suite", "Lire la suite →");
  return `
    <article class="article-card ${featured ? "article-card--featured" : ""} cat-${slug}">
      ${image}
      <span class="tag tag-${slug}">${esc(catLabel)}</span>
      <h2 class="article-card-title"><a href="${hrefArticle}">${esc(titre) || "(sans titre)"}</a></h2>
      <p class="article-card-resume">${esc(resume || "")}</p>
      <div class="article-card-meta"><img class="article-card-author-thumb" src="/images/stanley-mazile.webp" alt="Stanley Mazile" width="22" height="22" loading="lazy" decoding="async"><span>${esc(article.auteur || "Équipe Educa-Psy")} · ${formaterDate(article.date, langue)}</span></div>
      <a class="read-more" href="${hrefArticle}">${esc(lireArticle)}</a>
    </article>`;
}
function slugifyType(type) {
  const norm = retirerAccents((type || "").toLowerCase()).trim();
  if (norm === "insolite") return "insolite";
  if (norm === "savoir") return "savoir";
  return slugify(type || "");
}
function carteEmploiHTML(o, compact, langue) {
  const slug = slugifyType(o.type);
  const badge = o.type || "";
  const url = o._page || `emploi.html?id=${encodeURIComponent(o.id)}`;
  const titre = champ(o, "titre", langue) || "(sans titre)";
  const lieu = champ(o, "lieu", langue);
  const datePub = formaterDate(o.datePublication, langue);
  const metaParts = [o.organisation, lieu, datePub].filter(Boolean);
  const resumeLocal = champ(o, "resume", langue);
  const descLocal = champ(o, "description", langue);
  const texteResume = resumeLocal || (descLocal ? String(descLocal).slice(0, 160) + (String(descLocal).length > 160 ? "…" : "") : "");
  const lireSuite = (DICT && DICT[langue] && DICT[langue].lire_la_suite) || "Lire la suite →";
  const mediaHtml = o.image
    ? `<a href="${url}" class="job-card-media" tabindex="-1" aria-hidden="true"><img class="job-card-image" src="${esc(absolutiserImage(o.image))}" alt="${esc(titre)}" loading="lazy" width="1280" height="714" referrerpolicy="no-referrer" decoding="async"></a>`
    : "";
  return `
    <article class="job-card ${compact ? "job-card--compact " : ""}type-${slug}">
      ${mediaHtml}
      <div class="job-card-top">
        <span class="tag tag-${slug}">${esc(badge)}</span>
        ${o.svgMini || ""}
      </div>
      <h3 class="job-card-title"><a href="${url}">${esc(titre)}</a></h3>
      ${metaParts.length ? `<div class="job-card-meta">${metaParts.map(esc).join(" · ")}</div>` : ""}
      ${texteResume ? `<p class="job-card-desc">${esc(texteResume)}</p>` : ""}
      <div class="job-card-footer">
        <a href="${url}" class="see-all">${esc(lireSuite)}</a>
        <div class="job-card-liens">
          ${o.pdfUrl ? `<a href="${esc(o.pdfUrl)}" target="_blank" rel="noopener" class="see-all">📄 PDF</a>` : ""}
          ${o.lien ? `<a href="${esc(o.lien)}" target="_blank" rel="noopener" class="see-all">Source ↗</a>` : ""}
        </div>
      </div>
    </article>`;
}

/* ---------------- Dictionnaire d'interface (interface.js) ---------------- */
let DICT = null;
function chargerDictionnaire() {
  if (!existe("interface.js")) return null;
  const src = lire("interface.js");
  // Les blocs de langue sont des objets littéraux par langue ; on tente
  // d'extraire l'objet complet des traductions quelle que soit sa forme.
  for (const nom of ["TRADUCTIONS", "TEXTES", "I18N", "traductions", "textes"]) {
    const obj = extraireObjet(src, nom);
    if (obj && (obj.fr || obj.en)) return obj;
  }
  // Repli : extraction bloc par bloc (fr: { ... }, en: { ... }, ...)
  const dict = {};
  for (const l of LANGUES) {
    const pos = src.search(new RegExp(`(^|[^a-zA-Z])${l}\\s*:\\s*\\{`));
    if (pos < 0) continue;
    const debut = src.indexOf("{", pos);
    let profondeur = 0, i = debut, chaine = null, echappe = false;
    for (; i < src.length; i++) {
      const c = src[i];
      if (chaine) {
        if (echappe) { echappe = false; continue; }
        if (c === "\\") { echappe = true; continue; }
        if (c === chaine) chaine = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") { chaine = c; continue; }
      if (c === "{") profondeur++;
      else if (c === "}") { profondeur--; if (profondeur === 0) { i++; break; } }
    }
    try { dict[l] = vm.runInNewContext("(" + src.slice(debut, i) + ")", Object.create(null), { timeout: 2000 }); }
    catch { /* bloc illisible : on ignore */ }
  }
  return Object.keys(dict).length ? dict : null;
}
function texteUI(langue, cle, repli) {
  return (DICT && DICT[langue] && DICT[langue][cle]) || repli || "";
}

/* ---------------- URLs, hreflang, ressources ---------------- */
function urlPage(langue, fichier) {
  return langue === "fr" ? `${SITE}/${fichier}` : `${SITE}/${langue}/${fichier}`;
}
function liensHreflang(fichier, languesDispo) {
  const lignes = languesDispo.map(l => `  <link rel="alternate" hreflang="${l}" href="${urlPage(l, fichier)}">`);
  lignes.push(`  <link rel="alternate" hreflang="x-default" href="${urlPage("fr", fichier)}">`);
  return lignes.join("\n");
}
function injecterHreflang(html, fichier, languesDispo) {
  html = html.replace(/\n\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, "");
  const bloc = "\n" + liensHreflang(fichier, languesDispo);
  if (/<link rel="canonical"[^>]*>/.test(html)) return html.replace(/(<link rel="canonical"[^>]*>)/, "$1" + bloc);
  return html.replace("</head>", bloc + "\n</head>");
}
function scriptLangue(langue) {
  if (langue === "fr") return "";
  return `\n<script>try{localStorage.setItem("educapsy-langue","${langue}")}catch(e){}</script>`;
}
function absolutiserRessources(html) {
  html = html.replace(/(href|src)="(style\.css|interface\.js|articles-firebase\.js|emplois-firebase\.js|ticker\.js|auth-firebase\.js|newsletter-firebase\.js|firebase-config\.js|manifest\.json|logo\.svg|logo\.png)"/g, '$1="/$2"');
  html = html.replace(/(href|src)="(images\/[^"]*)"/g, '$1="/$2"');
  html = html.replace(/href="(contact\.html|a-propos\.html|connexion\.html|abonnement\.html|politique-de-confidentialite\.html|desabonnement\.html)"/g, 'href="/$1"');
  return html;
}
function assurerMeta(html, attr, valeur, contenu, ancreRegex) {
  const re = new RegExp(`<meta\\s+${attr}="${valeur}"[^>]*>`);
  const balise = `<meta ${attr}="${valeur}" content="${esc(contenu)}">`;
  if (re.test(html)) {
    return html.replace(re, balise);
  }
  if (ancreRegex && ancreRegex.test(html)) {
    return html.replace(ancreRegex, `$&\n${balise}`);
  }
  return html.replace("</head>", `${balise}\n</head>`);
}
function definirMeta(html, attr, valeur, contenu) {
  return assurerMeta(html, attr, valeur, contenu, /<meta\s+name="description"[^>]*>/);
}
function retirerMeta(html, attr, valeur) {
  return html.replace(new RegExp(`\\n?\\s*<meta\\s+${attr}="${valeur}"[^>]*>`, "g"), "");
}
function definirOg(html, prop, contenu) {
  return assurerMeta(html, "property", prop, contenu, /<meta\s+property="og:image"[^>]*>/);
}
function normaliserLiensAccueil(html, langue) {
  const cible = langue === "fr" ? "/" : `/${langue}/`;
  let res = html
    .replace(/<img class="logo-mark"([^>]*)>\s*>/g, '<img class="logo-mark"$1>')
    .replace(/href="index\.html"/g, `href="${cible}"`)
    .replace(/<img class="logo-mark" src="([^"]+)" alt="([^"]*)"(?!\s[^>]*width=)[^>]*>/g, '<img class="logo-mark" src="$1" alt="$2" decoding="async" width="46" height="46">');
  if (langue !== "fr") {
    res = res.replace(/href="\/"/g, `href="${cible}"`);
  }
  return res;
}
function selectionnerSimilaires(article, tousArticles, max = 2) {
  if (!Array.isArray(tousArticles) || !tousArticles.length) return [];
  const selection = [];
  const prior = Array.isArray(article.articlesSimilairesIds) ? article.articlesSimilairesIds : [];
  for (const pid of prior) {
    const m = tousArticles.find(a => a.id === pid && a.id !== article.id);
    if (m && !selection.some(s => s.id === m.id)) selection.push(m);
  }
  const catNorm = slugifyCategorie(article.categorie || "");
  for (const a of tousArticles) {
    if (selection.length >= max) break;
    if (a.id !== article.id && !selection.some(s => s.id === a.id) && slugifyCategorie(a.categorie || "") === catNorm) {
      selection.push(a);
    }
  }
  for (const a of tousArticles) {
    if (selection.length >= max) break;
    if (a.id !== article.id && !selection.some(s => s.id === a.id)) selection.push(a);
  }
  return selection.slice(0, max);
}
function rendreSimilairesHTML(article, langue, tousArticles) {
  const similaires = selectionnerSimilaires(article, tousArticles, 2);
  if (!similaires.length) return "";
  const titreSection = texteUI(langue, "articles_similaires", "Articles similaires");
  return `<h3>${esc(titreSection)}</h3>\n          <div class="articles-grid articles-grid--compact">\n            ${similaires.map(a => carteArticleHTML(a, false, langue)).join("\n            ")}\n          </div>`;
}

/* ---------------- Page article ---------------- */
const SEP_FIL = `<li class="breadcrumb-separator" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg></li>`;
function jsonLdArticle(article, langue, url) {
  const titre = champ(article, "titre", langue);
  const resume = champ(article, "resume", langue);
  const contenu = (langue === "fr" ? article.contenu : article[`contenu_${langue}`]) || article.contenu || [];
  const image = absolutiserImage(obtenirImageArticle(article));
  const imageAbs = image.startsWith("http") ? image : SITE + image;
  const dims = dimensionsImageArticle(article, image);
  const motsCles = motsClesArticle(article, langue);
  const iso = dateISO(article.date);
  const isoModif = dateISO(article.dateModif) || iso;
  const mots = contenu.filter(b => typeof b === "string").join(" ").split(/\s+/).filter(Boolean).length;
  const categorie = article.categorie || "";
  const accueil = texteUI(langue, "nav_accueil", "Accueil");
  const articles = texteUI(langue, "nav_articles", "Articles");
  const catLabel = categorie === "Éducation" ? texteUI(langue, "nav_education", categorie) : categorie === "Psychologie" ? texteUI(langue, "nav_psychologie", categorie) : categorie;
  const base = langue === "fr" ? SITE : `${SITE}/${langue}`;
  const newsArticle = {
    "@type": "NewsArticle",
    mainEntityOfPage: { "@type": "WebPage", "@id": url },
    headline: titre,
    description: resume,
    image: [{ "@type": "ImageObject", url: imageAbs, width: dims.width, height: dims.height }],
    datePublished: iso,
    dateModified: isoModif,
    articleSection: categorie,
    keywords: motsCles,
    inLanguage: langue,
    isAccessibleForFree: true,
    wordCount: mots,
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: [".article-title", ".article-chapeau"]
    },
    author: [{ "@type": "Person", name: article.auteur || "Stanley Mazile", url: `${SITE}/a-propos.html`, image: `${SITE}/images/stanley-mazile.webp` }],
    publisher: {
      "@type": "NewsMediaOrganization",
      name: "Educa-Psy",
      url: `${SITE}/`,
      publishingPrinciples: `${SITE}/a-propos.html`,
      logo: { "@type": "ImageObject", url: `${SITE}/logo.png`, width: 640, height: 640 }
    }
  };
  const fil = {
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: accueil, item: `${base}/` },
      { "@type": "ListItem", position: 2, name: articles, item: `${base}/articles.html` },
      { "@type": "ListItem", position: 3, name: catLabel, item: `${base}/articles.html?cat=${encodeURIComponent(categorie)}` },
      { "@type": "ListItem", position: 4, name: titre, item: url }
    ]
  };
  return `<script type="application/ld+json" id="jsonld-article">\n${JSON.stringify({ "@context": "https://schema.org", "@graph": [newsArticle, fil] }, null, 2)}\n</script>`;
}

function appliquerSeoEnTeteArticle(html, article, langue, url) {
  const titre = champ(article, "titre", langue);
  const resume = champ(article, "resume", langue);
  const fichier = article._page;
  const categorie = article.categorie || "";
  const iso = dateISO(article.date);
  const isoModif = dateISO(article.dateModif) || iso;
  const image = absolutiserImage(obtenirImageArticle(article));
  const imageAbs = image.startsWith("http") ? image : SITE + image;
  const dims = dimensionsImageArticle(article, image);
  const altImage = article.imageAlt || titre;
  const motsCles = motsClesArticle(article, langue);
  const auteur = article.auteur || "Stanley Mazile";

  html = html.replace(/<html lang="[^"]*">/, `<html lang="${langue}">`);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titre)} — Educa-Psy</title>`);
  html = assurerMeta(html, "name", "description", resume, /<title>[\s\S]*?<\/title>/);
  html = assurerMeta(html, "name", "keywords", motsCles, /<meta\s+name="description"[^>]*>/);
  html = assurerMeta(html, "name", "news_keywords", motsCles, /<meta\s+name="keywords"[^>]*>/);
  html = assurerMeta(html, "name", "author", auteur, /<meta\s+name="news_keywords"[^>]*>/);
  html = assurerMeta(html, "name", "robots", "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1", /<meta\s+name="author"[^>]*>/);

  html = assurerMeta(html, "property", "og:title", `${titre} — Educa-Psy`, /<meta\s+property="og:site_name"[^>]*>/);
  html = assurerMeta(html, "property", "og:description", resume, /<meta\s+property="og:title"[^>]*>/);
  html = assurerMeta(html, "property", "og:image", imageAbs, /<meta\s+property="og:description"[^>]*>/);
  html = assurerMeta(html, "property", "og:image:width", String(dims.width), /<meta\s+property="og:image"[^>]*>/);
  html = assurerMeta(html, "property", "og:image:height", String(dims.height), /<meta\s+property="og:image:width"[^>]*>/);
  html = assurerMeta(html, "property", "og:image:alt", altImage, /<meta\s+property="og:image:height"[^>]*>/);
  html = assurerMeta(html, "property", "og:url", url, /<meta\s+property="og:image:alt"[^>]*>/);
  html = assurerMeta(html, "property", "og:locale", OG_LOCALES[langue], /<meta\s+property="og:url"[^>]*>/);
  html = assurerMeta(html, "property", "article:published_time", iso, /<meta\s+property="og:locale"[^>]*>/);
  html = assurerMeta(html, "property", "article:modified_time", isoModif, /<meta\s+property="article:published_time"[^>]*>/);
  html = assurerMeta(html, "property", "article:section", categorie, /<meta\s+property="article:modified_time"[^>]*>/);
  html = assurerMeta(html, "property", "article:tag", motsCles, /<meta\s+property="article:section"[^>]*>/);
  html = assurerMeta(html, "property", "article:author", auteur, /<meta\s+property="article:tag"[^>]*>/);

  html = assurerMeta(html, "name", "twitter:card", "summary_large_image", /<meta\s+property="article:author"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:site", "@educapsyhaiti", /<meta\s+name="twitter:card"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:creator", "@educapsyhaiti", /<meta\s+name="twitter:site"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:title", `${titre} — Educa-Psy`, /<meta\s+name="twitter:creator"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:description", resume, /<meta\s+name="twitter:title"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:image", imageAbs, /<meta\s+name="twitter:description"[^>]*>/);
  html = assurerMeta(html, "name", "twitter:image:alt", altImage, /<meta\s+name="twitter:image"[^>]*>/);

  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  html = html.replace(/<script type="application\/ld\+json" id="jsonld-article">[\s\S]*?<\/script>/, jsonLdArticle(article, langue, url));
  html = injecterHreflang(html, fichier, article._langues);
  if (langue !== "fr" && !html.includes(`localStorage.setItem("educapsy-langue","${langue}")`)) {
    html = html.replace("</head>", scriptLangue(langue) + "\n</head>");
  }
  return html;
}

function ameliorerPageArticleExistante(article, gabarit, tousArticles) {
  const url = urlPage("fr", article._page);
  const image = absolutiserImage(obtenirImageArticle(article));
  const dims = dimensionsImageArticle(article, image);
  let html = appliquerSeoEnTeteArticle(gabarit, article, "fr", url);
  html = html.replace(
    /<img class="article-image"([^>]*)>/,
    (_, attrs) => {
      let clean = attrs
        .replace(/\s+loading="[^"]*"/g, "")
        .replace(/\s+fetchpriority="[^"]*"/g, "")
        .replace(/\s+decoding="[^"]*"/g, "")
        .replace(/\s+width="[^"]*"/g, "")
        .replace(/\s+height="[^"]*"/g, "");
      return `<img class="article-image"${clean} fetchpriority="high" decoding="sync" width="${dims.width}" height="${dims.height}">`;
    }
  );
  const similairesHtml = rendreSimilairesHTML(article, "fr", tousArticles);
  if (similairesHtml && html.includes('id="articles-similaires"')) {
    html = remplacerContenuConteneur(html, "articles-similaires", similairesHtml);
  }
  html = normaliserLiensAccueil(html, "fr");
  return html;
}

function construirePageArticle(article, langue, gabarit, tousArticles = []) {
  const titre = champ(article, "titre", langue);
  const resume = champ(article, "resume", langue);
  const contenu = (langue === "fr" ? article.contenu : article[`contenu_${langue}`]) || article.contenu || [];
  const fichier = article._page;
  const url = urlPage(langue, fichier);
  const categorie = article.categorie || "";
  const slugCat = slugifyCategorie(categorie);
  const iso = dateISO(article.date);
  const image = absolutiserImage(obtenirImageArticle(article));
  const dims = dimensionsImageArticle(article, image);
  const altImage = article.imageAlt || titre;
  const minutes = tempsLectureMinutes(contenu);
  const catLabel = categorie === "Éducation" ? texteUI(langue, "nav_education", categorie) : categorie === "Psychologie" ? texteUI(langue, "nav_psychologie", categorie) : categorie;
  const cleI18nCat = slugCat === "education" ? "nav_education" : slugCat === "psychologie" ? "nav_psychologie" : "";

  let html = appliquerSeoEnTeteArticle(gabarit, article, langue, url);

  /* ----- Corps : reconstruction de la zone article ----- */
  const iZone = html.indexOf('<div id="article-content"');
  const iFin = html.indexOf("</article>", iZone);
  if (iZone < 0 || iFin < 0) throw new Error("Gabarit article : zone introuvable");
  const avant = html.slice(0, iZone);
  const apres = html.slice(iFin);
  const ctaMatch = gabarit.match(/<aside class="cta-box article-cta-box"[\s\S]*?<\/aside>/);
  const cta = ctaMatch ? ctaMatch[0] : "";
  const partMatch = gabarit.match(/<div class="article-share-section">[\s\S]*?(?=<aside class="cta-box)/);
  let partage = partMatch ? partMatch[0] : "";
  const enc = encodeURIComponent;
  partage = partage
    .replace(/(class="share-action-btn share-whatsapp" href=")[^"]*(")/, `$1https://api.whatsapp.com/send?text=${enc(`${titre} — Educa-Psy ${url}`)}$2`)
    .replace(/(class="share-action-btn share-facebook" href=")[^"]*(")/, `$1https://www.facebook.com/sharer/sharer.php?u=${enc(url)}$2`)
    .replace(/(class="share-action-btn share-x" href=")[^"]*(")/, `$1https://x.com/intent/tweet?text=${enc(`${titre} — Educa-Psy`)}&url=${enc(url)}&via=educapsyhaiti$2`)
    .replace(/(class="share-action-btn share-linkedin" href=")[^"]*(")/, `$1https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}$2`);

  let corps = rendreContenuArticle(contenu);
  if (langue !== "fr") {
    corps = corps.replace(/src="images\//g, 'src="/images/').replace(/this\.src='images\/logo\.webp'/g, "this.src='/images/logo.webp'");
  }
  const hero = image ? `
            <figure class="article-hero">
              <img class="article-image" src="${esc(image)}" alt="${esc(altImage)}" fetchpriority="high" decoding="sync" width="${dims.width}" height="${dims.height}">
            </figure>` : "";
  const accueilHref = langue === "fr" ? "/" : `/${langue}/`;
  const zone = `<div id="article-content" data-article-id="${esc(article._dataId)}" data-prerendered="1">
          <article class="single-article">
            <nav class="breadcrumb-nav" aria-label="Fil d'Ariane">
              <ol class="breadcrumb-list">
                <li class="breadcrumb-item"><a class="breadcrumb-link" href="${accueilHref}" data-i18n="nav_accueil">${esc(texteUI(langue, "nav_accueil", "Accueil"))}</a></li>
                ${SEP_FIL}
                <li class="breadcrumb-item"><a class="breadcrumb-link" href="articles.html" data-i18n="nav_articles">${esc(texteUI(langue, "nav_articles", "Articles"))}</a></li>
                ${SEP_FIL}
                <li class="breadcrumb-item"><a class="breadcrumb-link" href="articles.html?cat=${enc(categorie)}"${cleI18nCat ? ` data-i18n="${cleI18nCat}"` : ""}>${esc(catLabel)}</a></li>
                ${SEP_FIL}
                <li class="breadcrumb-item current" aria-current="page"><span class="breadcrumb-current">${esc(titre)}</span></li>
              </ol>
            </nav>

            <header class="article-header">
              <div class="article-kicker-wrap">
                <a href="articles.html?cat=${enc(categorie)}" class="article-kicker cat-${slugCat}">
                  <span class="kicker-dot"></span>
                  <span${cleI18nCat ? ` data-i18n="${cleI18nCat}"` : ""}>${esc(catLabel)}</span>
                </a>
              </div>

              <h1 class="article-title">${esc(titre)}</h1>

              <div class="article-chapeau">
                <p>${esc(resume)}</p>
              </div>

              <div class="article-meta-bar">
                <div class="article-author-badge">
                  <img class="author-avatar author-avatar--photo" src="/images/stanley-mazile.webp" alt="Stanley Mazile" width="42" height="42">
                  <div class="author-details">
                    <span class="author-name">${esc(article.auteur || "Stanley Mazile")}</span>
                    <span class="author-role">Educa-Psy · Publication</span>
                  </div>
                </div>
                <div class="article-meta-info">
                  <a href="articles.html?cat=${enc(categorie)}" class="tag tag-${slugCat} meta-category-badge"${cleI18nCat ? ` data-i18n="${cleI18nCat}"` : ""}>${esc(catLabel)}</a>
                  <span class="meta-separator" aria-hidden="true">·</span>
                  <span class="article-date">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                    <time datetime="${iso}">${formaterDate(article.date, langue)}</time>
                  </span>
                  <span class="meta-separator" aria-hidden="true">·</span>
                  <span class="article-readtime">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                    <span>${minutes} <span data-i18n="temps_lecture_suffixe">${esc(texteUI(langue, "temps_lecture_suffixe", "min de lecture"))}</span></span>
                  </span>
                </div>
              </div>
            </header>
${hero}

            <div class="article-body">
${corps}
            </div>
            ${partage}
            ${cta}
          `;
  html = avant + zone + apres;
  const similairesHtml = rendreSimilairesHTML(article, langue, tousArticles);
  if (similairesHtml && html.includes('id="articles-similaires"')) {
    html = remplacerContenuConteneur(html, "articles-similaires", similairesHtml);
  }
  if (langue !== "fr") {
    html = remplacerTextesI18n(html, langue);
    html = absolutiserRessources(html);
  }
  html = normaliserLiensAccueil(html, langue);
  return html;
}

/* ---------------- Page fiche Rubriques (variante par clonage) ---------------- */
function construirePageFiche(fiche, langue) {
  const gabarit = lire(fiche._page);
  const titre = champ(fiche, "titre", langue);
  const resume = champ(fiche, "resume", langue);
  const fichier = fiche._page;
  const url = urlPage(langue, fichier);
  let html = gabarit;
  html = html.replace(/<html lang="[^"]*">/, `<html lang="${langue}">`);
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titre)} — Rubriques | Educa-Psy</title>`);
  html = definirMeta(html, "name", "description", resume);
  html = definirOg(html, "og:title", `${titre} — Rubriques | Educa-Psy`);
  html = definirOg(html, "og:description", resume);
  html = definirOg(html, "og:url", url);
  html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`);
  html = injecterHreflang(html, fichier, fiche._langues);
  if (langue !== "fr") html = html.replace("</head>", scriptLangue(langue) + "\n</head>");
  html = html.replace(/(<h1 class="article-title">)[^<]*(<\/h1>)/, `$1${esc(titre)}$2`);
  html = html.replace(/(<span class="breadcrumb-current">)[^<]*(<\/span>)/, `$1${esc(titre)}$2`);
  html = html.replace(/(<div class="article-chapeau">\s*<p>)[^<]*(<\/p>)/, `$1${esc(resume)}$2`);
  if (langue !== "fr") html = absolutiserRessources(html);
  return html;
}
/* ---------------- Partie 4 : corpus, listes, sitemap, assemblage ---------------- */

function extraireIdsRemplacees() {
  if (!existe("articles-firebase.js")) return new Set();
  const src = lire("articles-firebase.js");
  const m = src.match(/ARTICLES_REMPLACES_IDS\s*=\s*new Set\(\[([\s\S]*?)\]\)/);
  if (!m) return new Set();
  return new Set([...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]));
}

function decoderEntites(s) {
  return String(s || "")
    .replace(/&rsquo;|&#8217;|&#39;/g, "'")
    .replace(/&laquo;\s?/g, "« ").replace(/\s?&raquo;/g, " »")
    .replace(/&quot;/g, '"').replace(/&amp;/g, "&")
    .replace(/<[^>]*>/g, "");
}

/* Carte page -> article : les pages statiques portent data-article-id
   (identifiant du document Firestore depuis la migration du 28 nov. 2026). */
function cartographierPagesArticles() {
  const map = {};
  for (const f of listerHtmlRacine()) {
    const m = lire(f).match(/data-article-id="([^"]+)"/);
    if (m) map[m[1]] = f;
  }
  return map;
}

/* Carte titre -> page : les pages fiches sont artisanales, on les repère
   par leur <h1 class="article-title">. */
function cartographierPagesParH1() {
  const map = {};
  for (const f of listerHtmlRacine()) {
    const m = lire(f).match(/<h1 class="article-title">([\s\S]*?)<\/h1>/);
    if (m) map[cleTitre(decoderEntites(m[1]))] = f;
  }
  return map;
}

function listerHtmlRacine() {
  return readdirSync(RACINE).filter(f => f.endsWith(".html"));
}

/* Remplace le contenu de l'élément portant l'id donné (scan par profondeur
   de balise, en tenant compte des balises imbriquées de même nom). */
function remplacerContenuConteneur(html, id, contenu) {
  const idx = html.indexOf(`id="${id}"`);
  if (idx < 0) { console.warn(`Conteneur #${id} introuvable`); return html; }
  const debutBalise = html.lastIndexOf("<", idx);
  const finBalise = html.indexOf(">", idx);
  const nomBalise = (html.slice(debutBalise + 1, finBalise).match(/^[a-zA-Z0-9]+/) || ["div"])[0].toLowerCase();
  const re = new RegExp(`<${nomBalise}(\\s|>)|</${nomBalise}>`, "g");
  re.lastIndex = finBalise + 1;
  let profondeur = 1, m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith("</")) { profondeur--; if (profondeur === 0) break; }
    else profondeur++;
  }
  if (!m) { console.warn(`Fermeture du conteneur #${id} introuvable`); return html; }
  return html.slice(0, finBalise + 1) + "\n" + contenu + "\n" + html.slice(m.index);
}

/* Échange les textes des éléments data-i18n « feuilles » (sans balise interne)
   avec le dictionnaire de la langue cible. Le reste est géré par le JS du site. */
function remplacerTextesI18n(html, langue) {
  if (langue === "fr" || !DICT) return html;
  return html.replace(/(<[^>]*\bdata-i18n="([^"]+)"[^>]*>)([^<]*)(<\/[a-zA-Z0-9]+>)/g,
    (tout, ouverture, cle, texte, fermeture) => {
      const t = DICT[langue] && DICT[langue][cle];
      return t ? ouverture + t + fermeture : tout;
    });
}

/* URLs des pages listes : l'accueil vit à la racine du dossier de langue. */
function urlListe(langue, fichier) {
  if (fichier === "index.html") return langue === "fr" ? `${SITE}/` : `${SITE}/${langue}/`;
  return urlPage(langue, fichier);
}
function liensHreflangListe(fichier, languesDispo) {
  const lignes = languesDispo.map(l => `  <link rel="alternate" hreflang="${l}" href="${urlListe(l, fichier)}">`);
  lignes.push(`  <link rel="alternate" hreflang="x-default" href="${urlListe("fr", fichier)}">`);
  return lignes.join("\n");
}
function injecterHreflangListe(html, fichier, languesDispo) {
  html = html.replace(/\n\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, "");
  const bloc = "\n" + liensHreflangListe(fichier, languesDispo);
  if (/<link rel="canonical"[^>]*>/.test(html)) return html.replace(/(<link rel="canonical"[^>]*>)/, "$1" + bloc);
  return html.replace("</head>", bloc + "\n</head>");
}

const TEXTES_LISTES = {
  "index.html": {
    fr: ["Educa-Psy — Éducation et psychologie", "Educa-Psy publie des actualités, ressources et rubriques en éducation et psychologie."],
    en: ["Educa-Psy — Education and Psychology", "Educa-Psy publishes news, resources and features on education and psychology."],
    ht: ["Educa-Psy — Edikasyon ak sikoloji", "Educa-Psy pibliye nouvèl, resous ak ribrik sou edikasyon ak sikoloji."],
    es: ["Educa-Psy — Educación y psicología", "Educa-Psy publica noticias, recursos y secciones sobre educación y psicología."],
  },
  "articles.html": {
    fr: ["Tous les articles — Educa-Psy", "Parcourez tous les articles Educa-Psy en éducation et psychologie."],
    en: ["All Articles — Educa-Psy", "Browse all Educa-Psy articles on education and psychology."],
    ht: ["Tout atik yo — Educa-Psy", "Gade tout atik Educa-Psy sou edikasyon ak sikoloji."],
    es: ["Todos los artículos — Educa-Psy", "Explora todos los artículos de Educa-Psy sobre educación y psicología."],
  },
  "emplois.html": {
    fr: ["Rubriques — Educa-Psy", "Découvrez nos rubriques : faits insolites et savoirs utiles en éducation, psychologie, bien-être et santé mentale publiés par Educa-Psy."],
    en: ["Features — Educa-Psy", "Discover our features: unusual facts and useful knowledge on education, psychology, well-being and mental health published by Educa-Psy."],
    ht: ["Ribrik — Educa-Psy", "Dekouvri ribrik nou yo : fe ensolit ak konesans itil sou edikasyon, sikoloji, byennèt ak sante mantal, Educa-Psy pibliye."],
    es: ["Secciones — Educa-Psy", "Descubre nuestras secciones: datos insólitos y conocimientos útiles sobre educación, psicología, bienestar y salud mental publicados por Educa-Psy."],
  },
};

/* Construit une page liste complète dans une langue : cartes pré-rendues,
   et pour les variantes, tête adaptée (langue, titre, canonical, hreflang). */
function construireListe(fichier, langue, articles, fiches) {
  let html = lire(fichier);
  const vedette = articles.find(a => a.aLaUne === true) || articles[0];
  const recents = articles.filter(a => a !== vedette).slice(0, 3);
  if (fichier === "index.html") {
    if (vedette) html = remplacerContenuConteneur(html, "featured-article", carteArticleHTML(vedette, true, langue));
    html = remplacerContenuConteneur(html, "articles-recents", recents.map(a => carteArticleHTML(a, false, langue)).join("\n"));
    html = remplacerContenuConteneur(html, "opportunites-apercu", fiches.slice(0, 3).map(f => carteEmploiHTML(f, true, langue)).join("\n"));
  } else if (fichier === "articles.html") {
    html = remplacerContenuConteneur(html, "articles-grid", articles.slice(0, 9).map(a => carteArticleHTML(a, false, langue)).join("\n"));
  } else if (fichier === "emplois.html") {
    html = remplacerContenuConteneur(html, "emplois-grid", fiches.slice(0, 9).map(f => carteEmploiHTML(f, false, langue)).join("\n"));
  }
  const [titrePage, description] = (TEXTES_LISTES[fichier] || {})[langue] || [];
  if (langue !== "fr") {
    html = html.replace(/<html lang="[^"]*">/, `<html lang="${langue}">`);
    if (titrePage) {
      html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(titrePage)}</title>`);
      html = definirOg(html, "og:title", titrePage);
      html = definirMeta(html, "name", "twitter:title", titrePage);
    }
    if (description) {
      html = definirMeta(html, "name", "description", description);
      html = definirOg(html, "og:description", description);
      html = definirMeta(html, "name", "twitter:description", description);
    }
    html = html.replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${urlListe(langue, fichier)}$2`);
    html = definirOg(html, "og:url", urlListe(langue, fichier));
    html = html.replace("</head>", scriptLangue(langue) + "\n</head>");
    html = remplacerTextesI18n(html, langue);
    html = absolutiserRessources(html);
  }
  html = normaliserLiensAccueil(html, langue);
  html = injecterHreflangListe(html, fichier, LANGUES);
  return html;
}

/* ---------------- Sitemap ---------------- */
function entreesSitemap(fichier, langues, lastmod, urlFn) {
  const alts = langues.map(l => `    <xhtml:link rel="alternate" hreflang="${l}" href="${urlFn(l, fichier)}"/>`).join("\n")
    + `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${urlFn("fr", fichier)}"/>`;
  return langues.map(l => `  <url>\n    <loc>${urlFn(l, fichier)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ""}${alts}\n  </url>`).join("\n");
}

function regenererSitemap(articles, fiches) {
  const ancien = existe("sitemap.xml") ? lire("sitemap.xml") : "";
  const pagesGerees = new Set();
  for (const l of LANGUES) {
    for (const f of ["index.html", "articles.html", "emplois.html"]) pagesGerees.add(urlListe(l, f));
    for (const a of articles) pagesGerees.add(urlPage(l, a._page));
    for (const f of fiches) pagesGerees.add(urlPage(l, f._page));
  }
  const blocsConserves = [];
  for (const bloc of ancien.match(/<url>[\s\S]*?<\/url>/g) || []) {
    const loc = (bloc.match(/<loc>([^<]*)<\/loc>/) || [])[1];
    if (loc && !pagesGerees.has(loc)) blocsConserves.push(bloc);
  }
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const morceaux = [];
  for (const f of ["index.html", "articles.html", "emplois.html"])
    morceaux.push(entreesSitemap(f, LANGUES, aujourdhui, urlListe));
  morceaux.push(...blocsConserves);
  for (const a of articles)
    morceaux.push(entreesSitemap(a._page, a._langues, (dateISO(a.date) || "").slice(0, 10) || aujourdhui, urlPage));
  for (const f of fiches)
    morceaux.push(entreesSitemap(f._page, f._langues, (dateISO(f.datePublication) || "").slice(0, 10) || aujourdhui, urlPage));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${morceaux.join("\n")}\n</urlset>\n`;
  ecrire("sitemap.xml", xml);
}

/* ---------------- Assemblage ---------------- */
async function main() {
  DICT = chargerDictionnaire();
  const idsRemplacees = extraireIdsRemplacees();

  /* --- Articles : Firestore (source unique depuis la migration) + reliquat local --- */
  const srcAf = existe("articles-firebase.js") ? lire("articles-firebase.js") : "";
  const locauxArt = (extraireLitteral(srcAf, "ARTICLES_PUBLIES_LOCAUX") || []).map(normaliserContenu);
  const fsArt = (await chargerCollection("articles")).map(normaliserContenu)
    .filter(a => a && a.titre && !idsRemplacees.has(a.id));
  const titresFs = new Set(fsArt.map(a => cleTitre(a.titre)));
  const articles = [...fsArt, ...locauxArt.filter(a => a && a.titre && !titresFs.has(cleTitre(a.titre)))];
  const pagesArticles = cartographierPagesArticles();
  for (const a of articles) {
    a._dataId = a.id;
    a._page = pagesArticles[a.id] || a.urlStatique || (slugify(a.titre) + ".html");
    a._langues = ["fr", ...["en", "ht", "es"].filter(l => a[`titre_${l}`] && a[`contenu_${l}`])];
  }
  articles.sort((x, y) => String(dateISO(y.date) || "").localeCompare(String(dateISO(x.date) || "")));

  /* --- Fiches Rubriques --- */
  const srcEf = existe("emplois-firebase.js") ? lire("emplois-firebase.js") : "";
  const locauxFiches = extraireLitteral(srcEf, "FICHES_SAVOIR_INTEGREES") || [];
  const fsFiches = (await chargerCollection("emplois")).filter(f => f && f.titre);
  const titresFsFiches = new Set(fsFiches.map(f => cleTitre(f.titre)));
  const fiches = [...fsFiches, ...locauxFiches.filter(f => f && f.titre && !titresFsFiches.has(cleTitre(f.titre)))];
  const pagesParH1 = cartographierPagesParH1();
  for (const f of fiches) {
    f._page = pagesParH1[cleTitre(f.titre)] || f.url || (slugify(f.titre) + ".html");
    f._langues = ["fr", ...["en", "ht", "es"].filter(l => f[`titre_${l}`])];
  }
  fiches.sort((x, y) => String(dateISO(y.datePublication) || "").localeCompare(String(dateISO(x.datePublication) || "")));

  console.log(`Corpus : ${articles.length} articles, ${fiches.length} fiches.`);

  /* --- Pages articles --- */
  const gabaritDefaut = lire("harcelement-scolaire-unesco.html");
  for (const a of articles) {
    const pageExiste = existe(a._page);
    const gabarit = pageExiste ? lire(a._page) : gabaritDefaut;
    if (!pageExiste) ecrire(a._page, construirePageArticle(a, "fr", gabaritDefaut, articles));
    else ecrire(a._page, ameliorerPageArticleExistante(a, gabarit, articles));
    for (const l of a._langues) {
      if (l === "fr") continue;
      ecrire(`${l}/${a._page}`, construirePageArticle(a, l, pageExiste ? lire(a._page) : gabaritDefaut, articles));
    }
  }

  /* --- Pages fiches --- */
  for (const f of fiches) {
    if (!existe(f._page)) { console.warn(`Fiche sans page statique : ${f.titre} (${f._page}) — variantes ignorées.`); continue; }
    ecrire(f._page, injecterHreflang(lire(f._page), f._page, f._langues));
    for (const l of f._langues) {
      if (l === "fr") continue;
      ecrire(`${l}/${f._page}`, construirePageFiche(f, l));
    }
  }

  /* --- Pages listes --- */
  for (const f of ["index.html", "articles.html", "emplois.html"]) {
    ecrire(f, construireListe(f, "fr", articles, fiches));
    for (const l of LANGUES) {
      if (l === "fr") continue;
      ecrire(`${l}/${f}`, construireListe(f, l, articles, fiches));
    }
  }

  /* --- Sitemap, news sitemap et RSS --- */
  regenererSitemap(articles, fiches);
  regenererNewsSitemap(articles);
  regenererRss(articles);

  console.log(`Terminé : ${fichiersEcrits.length} fichiers écrits.`);
  for (const f of fichiersEcrits) console.log("  " + f);
}

main().catch(e => { console.error("ÉCHEC :", e); process.exit(1); });

/* ------------- News sitemap (articles de moins de 48 h) ------------- */
function regenererNewsSitemap(articles) {
  const limite = Date.now() - 48 * 3600 * 1000;
  const recents = articles.filter(a => {
    const t = new Date(dateISO(a.date) || 0).getTime();
    return t && t <= Date.now() + 3600 * 1000 && t >= limite;
  });
  const entrees = recents.map(a => {
    const iso = dateISO(a.date);
    const image = absolutiserImage(obtenirImageArticle(a));
    const imageAbs = image && image.startsWith("http") ? image : (image ? SITE + image : "");
    return `  <url>
    <loc>${SITE}/${a._page}</loc>
    <news:news>
      <news:publication>
        <news:name>Educa-Psy</news:name>
        <news:language>fr</news:language>
      </news:publication>
      <news:publication_date>${iso}</news:publication_date>
      <news:title>${esc(a.titre)}</news:title>${a.motsCles ? `
      <news:keywords>${esc(a.motsCles)}</news:keywords>` : ""}
    </news:news>${imageAbs ? `
    <image:image>
      <image:loc>${esc(imageAbs)}</image:loc>
    </image:image>` : ""}
  </url>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${entrees.join("\n")}
</urlset>
`;
  ecrire("news-sitemap.xml", xml);
  console.log(`News sitemap : ${recents.length} articles de moins de 48 h.`);
}

/* ------------- Flux RSS (tous les articles, plus récents d'abord) ------------- */
function regenererRss(articles) {
  const maintenant = new Date().toUTCString();
  const items = articles.map(a => {
    const iso = dateISO(a.date);
    const pub = iso ? new Date(iso).toUTCString() : maintenant;
    const url = `${SITE}/${a._page}`;
    const resume = String(a.resume || "").replace(/]]>/g, "]] >");
    return `    <item>
      <title>${esc(a.titre)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <pubDate>${pub}</pubDate>
      <dc:creator>${esc(a.auteur || "Stanley Mazile")}</dc:creator>
      <category>${esc(a.categorie || "")}</category>
      <description><![CDATA[${resume}]]></description>
    </item>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>Educa-Psy — Éducation et Psychologie</title>
    <link>https://educa-psy.web.app/</link>
    <description>Actualités et ressources en éducation et psychologie.</description>
    <language>fr</language>
    <atom:link href="https://educa-psy.web.app/rss.xml" rel="self" type="application/rss+xml" />
    <lastBuildDate>${maintenant}</lastBuildDate>
    <image>
      <url>https://educa-psy.web.app/logo.png</url>
      <title>Educa-Psy</title>
      <link>https://educa-psy.web.app/</link>
    </image>

${items.join("\n\n")}
  </channel>
</rss>
`;
  ecrire("rss.xml", xml);
  console.log(`RSS : ${articles.length} articles.`);
}
