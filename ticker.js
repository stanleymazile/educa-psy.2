/* ============================================================
   EDUCA-PSY — ticker.js
   ============================================================
   Bandeau défilant des dernières manchettes, affiché sur toutes
   les pages. Lit les 6 articles les plus récents dans Firestore.
   ============================================================ */

import { chargerArticles } from "./articles-firebase.js";

let tokenRenduTicker = 0;

function echapperHTML(texte) {
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

function langueTicker() {
  if (window.EducaPsyI18n && typeof window.EducaPsyI18n.langue === "function") {
    return window.EducaPsyI18n.langue();
  }
  const m = window.location.pathname.match(/^\/(en|ht|es)(\/|$)/i);
  return m ? m[1].toLowerCase() : "fr";
}

function hrefArticleTicker(a, lang) {
  if (a.urlStatique) {
    const propre = String(a.urlStatique).replace(/^\/+/, "");
    if (a.frUniquement) return `/${propre}`;
    return lang === "fr" ? `/${propre}` : `/${lang}/${propre}`;
  }
  return `/article.html?id=${encodeURIComponent(a.id)}${lang !== "fr" ? `&lang=${encodeURIComponent(lang)}` : ""}`;
}

function rendreLiensTicker(zone, articles, lang) {
  const liens = articles.map(a => {
    const titre = (lang !== "fr" && a[`titre_${lang}`]) ? a[`titre_${lang}`] : (a.titre || "");
    const href = hrefArticleTicker(a, lang);
    return `<a href="${echapperHTML(href)}">${echapperHTML(titre)}</a>`;
  });
  zone.innerHTML = [...liens, ...liens].join("");
  if (window.EducaPsyI18n && typeof window.EducaPsyI18n.mettreAJourLiensLocalises === "function") {
    window.EducaPsyI18n.mettreAJourLiensLocalises(lang);
  }
}

async function initTicker() {
  const zone = document.getElementById("ticker-track");
  if (!zone) return;
  const token = ++tokenRenduTicker;
  const lang = langueTicker();

  try {
    const tous = await chargerArticles();
    if (token !== tokenRenduTicker) return;
    const articles = (tous || []).slice(0, 6);

    if (!articles.length) {
      const bandeau = document.getElementById("ticker-bar");
      if (bandeau) bandeau.style.display = "none";
      return;
    }

    // Dupliqué une fois pour un défilement continu sans "trou".
    // Le séparateur (point doré) est ajouté en CSS après chaque lien.
    rendreLiensTicker(zone, articles, lang);

    if (lang !== "fr" && window.EducaPsyI18n && typeof window.EducaPsyI18n.traduireTexteAuto === "function") {
      const aTraduire = articles.filter(a => !a[`titre_${lang}`] && a.titre);
      if (aTraduire.length) {
        await Promise.all(aTraduire.map(async (a) => {
          const trad = await window.EducaPsyI18n.traduireTexteAuto(a.titre, lang, "fr");
          if (trad) a[`titre_${lang}`] = trad;
        }));
        if (token === tokenRenduTicker) {
          rendreLiensTicker(zone, articles, lang);
        }
      }
    }
  } catch (err) {
    console.error("Erreur Firestore (ticker) :", err);
    const bandeau = document.getElementById("ticker-bar");
    if (bandeau) bandeau.style.display = "none";
  }
}

window.addEventListener("educapsy-langue-changee", initTicker);
document.addEventListener("DOMContentLoaded", initTicker);
