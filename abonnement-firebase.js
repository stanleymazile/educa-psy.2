/* ============================================================
   EDUCA-PSY — abonnement-firebase.js
   Page dédiée abonnement.html
   ============================================================ */

import { db } from "./firebase-config.js";
import { doc, setDoc, updateDoc, getDoc, Timestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { echapperHTML, idDepuisEmail, notifierInscriptionNewsletter } from "./newsletter-shared.js";

function t(cle) {
  return window.EducaPsyI18n ? window.EducaPsyI18n.texte(cle) : cle;
}

document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("abonnement-form");
  if (!form) return;

  const bouton = document.getElementById("abonnement-submit");
  const messageZone = document.getElementById("abonnement-message");

  // Pré-remplir si email passé en paramètre URL (?email=...)
  const params = new URLSearchParams(window.location.search);
  const emailParam = params.get("email");
  if (emailParam) {
    const input = document.getElementById("abonnement-email");
    if (input) input.value = emailParam;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const honeypot = form.querySelector('input[name="_gotcha"]');
    if (honeypot && honeypot.value.trim()) return;

    const email = document.getElementById("abonnement-email").value.trim();
    if (!email) return;

    bouton.disabled = true;
    bouton.textContent = t("abo_envoi_cours");
    messageZone.innerHTML = "";

    try {
      const docRef = doc(db, "newsletter", idDepuisEmail(email));
      const existing = await getDoc(docRef);

      if (existing.exists()) {
        // Réabonnement : met à jour seulement actif et date
        await updateDoc(docRef, { actif: true, date: Timestamp.now() });
      } else {
        // Nouvel abonné : crée le document complet
        await setDoc(docRef, { email, date: Timestamp.now(), actif: true });
      }
      await notifierInscriptionNewsletter(email);

      form.style.display = "none";
      messageZone.innerHTML = `
        <div class="formulaire-message succes" style="text-align:center; padding:2rem;">
          <div style="font-size:2.5rem; margin-bottom:1rem;">🎉</div>
          <strong>${echapperHTML(t("abo_succes_titre"))}</strong><br>
          <span style="font-size:0.9rem; opacity:0.85;">${echapperHTML(t("abo_succes_desc"))} <strong>${echapperHTML(email)}</strong></span>
        </div>`;
    } catch (err) {
      console.error("Erreur abonnement :", err);
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("abo_erreur"))}</div>`;
      bouton.disabled = false;
      bouton.textContent = t("abo_bouton_gratuit");
    }
  });
});
