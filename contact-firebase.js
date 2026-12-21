/* ============================================================
   EDUCA-PSY — contact-firebase.js
   ============================================================
   Envoie les messages du formulaire de contact vers la
   collection Firestore "messages". Consultez-les dans
   Firebase Console → Firestore Database → Données → messages.
   ============================================================ */

import { db } from "./firebase-config.js";
import { collection, addDoc, Timestamp } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";

function t(cle) {
  return window.EducaPsyI18n ? window.EducaPsyI18n.texte(cle) : cle;
}

function echapperHTML(texte) {
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

function initFormulaireContact() {
  const form = document.getElementById("contact-form");
  if (!form) return; // pas sur la page contact

  const bouton = document.getElementById("contact-submit");
  const messageZone = document.getElementById("contact-message");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    const honeypot = form.querySelector('input[name="_gotcha"]');
    if (honeypot && honeypot.value.trim()) return;

    const nom = document.getElementById("contact-nom").value.trim();
    const email = document.getElementById("contact-email").value.trim();
    const sujet = document.getElementById("contact-sujet").value.trim();
    const message = document.getElementById("contact-texte").value.trim();

    if (!nom || !email || !message) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("champs_obligatoires"))}</div>`;
      return;
    }

    bouton.disabled = true;
    bouton.textContent = t("contact_envoi_cours");
    messageZone.innerHTML = "";

    try {
      await addDoc(collection(db, "messages"), {
        nom, email, sujet, message,
        date: Timestamp.now(),
        lu: false
      });

      // Copie courriel vers l'équipe Educa-Psy (FormSubmit) : facultative,
      // elle ne bloque jamais l'enregistrement du message ci-dessus.
      fetch("https://formsubmit.co/ajax/educapsyhaiti@gmail.com", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({
          _subject: `Nouveau message Educa-Psy — ${sujet || "Sans sujet"} (${nom})`,
          _replyto: email,
          _template: "table",
          Nom: nom,
          "E-mail": email,
          Sujet: sujet,
          Message: message
        })
      }).catch(() => {});
      form.reset();
      messageZone.innerHTML = `<div class="formulaire-message succes">${echapperHTML(t("contact_succes"))}</div>`;
    } catch (err) {
      console.error("Erreur Firestore (contact) :", err);
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("contact_erreur"))}</div>`;
    } finally {
      bouton.disabled = false;
      bouton.textContent = t("contact_envoyer");
    }
  });
}

document.addEventListener("DOMContentLoaded", initFormulaireContact);
