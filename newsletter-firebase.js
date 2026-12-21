/* ============================================================
   EDUCA-PSY — newsletter-firebase.js
   ============================================================
   Inscription newsletter →
   1. Enregistrement dans Firestore
   2. Email de bienvenue via EmailJS + ajout dans Brevo (en parallèle)
   ============================================================ */

import { db } from "./firebase-config.js";
import { doc, setDoc, updateDoc, getDoc, Timestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { echapperHTML, idDepuisEmail, notifierInscriptionNewsletter } from "./newsletter-shared.js";

function t(cle) {
  return window.EducaPsyI18n ? window.EducaPsyI18n.texte(cle) : cle;
}

/* ── Widget newsletter (toutes les pages) ─────────────────── */

function initNewsletter() {
  const form = document.getElementById("newsletter-form");
  if (!form) return;

  const bouton = document.getElementById("newsletter-submit");
  const messageZone = document.getElementById("newsletter-message");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const honeypot = form.querySelector('input[name="_gotcha"]');
    if (honeypot && honeypot.value.trim()) return;

    const email = document.getElementById("newsletter-email").value.trim();
    if (!email) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("champs_obligatoires"))}</div>`;
      return;
    }

    bouton.disabled = true;
    messageZone.innerHTML = "";

    try {
      // 1. Firestore — créer ou réactiver
      const docRef = doc(db, "newsletter", idDepuisEmail(email));
      const existing = await getDoc(docRef);
      if (existing.exists()) {
        await updateDoc(docRef, { actif: true, date: Timestamp.now() });
      } else {
        await setDoc(docRef, { email, date: Timestamp.now(), actif: true });
      }

      // 2. Email de bienvenue + Brevo en parallèle
      await notifierInscriptionNewsletter(email);

      form.reset();
      messageZone.innerHTML = `<div class="formulaire-message succes">${echapperHTML(t("newsletter_succes"))}</div>`;
    } catch (err) {
      console.error("Erreur newsletter :", err);
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("contact_erreur"))}</div>`;
    } finally {
      bouton.disabled = false;
    }
  });
}

/* ── Page desabonnement.html ──────────────────────────────── */

function initDesabonnement() {
  const form = document.getElementById("desabo-form");
  if (!form) return;

  const bouton = document.getElementById("desabo-submit");
  const messageZone = document.getElementById("desabo-message");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("desabo-email").value.trim();
    if (!email) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("champs_obligatoires"))}</div>`;
      return;
    }

    bouton.disabled = true;
    messageZone.innerHTML = "";

    try {
      // 1. Firestore — vérification de l'existence avant désactivation
      const docRef = doc(db, "newsletter", idDepuisEmail(email));
      const existing = await getDoc(docRef);

      if (existing.exists()) {
        await updateDoc(docRef, { actif: false, date: Timestamp.now() });
      } else {
        await setDoc(docRef, { email, date: Timestamp.now(), actif: false });
      }
      // Note : la désinscription Brevo se fait via le lien en bas de chaque newsletter

      form.reset();
      const lang = window.EducaPsyI18n && typeof window.EducaPsyI18n.langue === "function"
        ? window.EducaPsyI18n.langue()
        : "fr";
      const lienAbo = `/abonnement.html?email=${encodeURIComponent(email)}${lang !== "fr" ? `&lang=${encodeURIComponent(lang)}` : ""}`;
      messageZone.innerHTML = `
        <div class="formulaire-message succes">
          ${echapperHTML(t("desabo_succes"))}<br>
          <small style="margin-top:0.5rem;display:block;">
            ${echapperHTML(t("desabo_reabonner_texte"))}
            <a href="${echapperHTML(lienAbo)}" style="color:inherit;font-weight:600;">${echapperHTML(t("desabo_reabonner_lien"))}</a>.
          </small>
        </div>`;
    } catch (err) {
      console.error("Erreur désabonnement :", err);
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("desabo_erreur"))}</div>`;
    } finally {
      bouton.disabled = false;
    }
  });
}

/* ── Lancement ────────────────────────────────────────────── */

document.addEventListener("DOMContentLoaded", () => {
  initNewsletter();
  initDesabonnement();
});
