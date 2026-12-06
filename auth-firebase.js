/* ============================================================
   EDUCA-PSY — auth-firebase.js
   ============================================================
   Connexion email/mot de passe + Google via popup
   ============================================================ */

import { auth } from "./firebase-config.js";
import {
  onAuthStateChanged,
  signOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  getRedirectResult
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";

function t(cle) {
  return window.EducaPsyI18n ? window.EducaPsyI18n.texte(cle) : cle;
}

function echapperHTML(texte) {
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

function langueActuelle() {
  return window.EducaPsyI18n && typeof window.EducaPsyI18n.langue === "function"
    ? window.EducaPsyI18n.langue()
    : "fr";
}

function hrefConnexion() {
  const lang = langueActuelle();
  return lang !== "fr" ? `/connexion.html?lang=${encodeURIComponent(lang)}` : "/connexion.html";
}

let utilisateurCourant = null;
let rafraichirPageAuth = null;

/* ---------- Zone "connexion" commune à toutes les pages ---------- */

function afficherAuthZone(user) {
  const zone = document.getElementById("auth-zone");
  if (!zone) return;

  if (user) {
    const email = echapperHTML(user.email || "");
    zone.innerHTML = `
      <span class="auth-user-email" title="${email}">${email}</span>
      <button class="util-btn" id="btn-deconnexion" data-i18n="auth_deconnexion">${echapperHTML(t("auth_deconnexion"))}</button>`;
    const btn = document.getElementById("btn-deconnexion");
    if (btn) btn.addEventListener("click", () => signOut(auth));
  } else {
    zone.innerHTML = `<a class="util-btn" href="${hrefConnexion()}" data-i18n="auth_lien">${echapperHTML(t("auth_lien"))}</a>`;
    if (window.EducaPsyI18n && typeof window.EducaPsyI18n.mettreAJourLiensLocalises === "function") {
      window.EducaPsyI18n.mettreAJourLiensLocalises(langueActuelle());
    }
  }
}

function initAuthZone() {
  if (!document.getElementById("auth-zone")) return;
  onAuthStateChanged(auth, (user) => {
    utilisateurCourant = user || null;
    afficherAuthZone(utilisateurCourant);
  });
}

/* ---------- Connexion Google ---------- */

async function initGoogleSignIn() {
  // getRedirectResult conservé au cas où une ancienne redirection traînerait
  try {
    const result = await getRedirectResult(auth);
    if (result && result.user) {
      console.log("Google redirect complété :", result.user.email);
    }
  } catch (err) {
    console.warn("getRedirectResult (ignoré) :", err.code);
  }

  const btnGoogle = document.getElementById("btn-google");
  if (!btnGoogle) return;

  btnGoogle.addEventListener("click", async () => {
    const messageZone = document.getElementById("auth-message");
    btnGoogle.disabled = true;
    if (messageZone) messageZone.innerHTML = "";

    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });

    try {
      // ✅ Utilisation systématique de la popup pour assurer la stabilité sur GitHub Pages
      await signInWithPopup(auth, provider);
    } catch (err) {
      console.error("Erreur Google Sign-In :", err.code, err.message);
      if (messageZone) messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(traduireErreur(err.code))}</div>`;
    } finally {
      btnGoogle.disabled = false;
    }
  });
}

/* ---------- Page connexion.html ---------- */

function initAuthPage() {
  const form = document.getElementById("auth-form");
  if (!form) return;

  const ongletConnexion = document.getElementById("onglet-connexion");
  const ongletInscription = document.getElementById("onglet-inscription");
  const boutonSubmit = document.getElementById("auth-submit");
  const messageZone = document.getElementById("auth-message");
  const zoneConnecte = document.getElementById("auth-deja-connecte");

  let mode = "connexion";

  function majOnglets(effacerMessage = true) {
    ongletConnexion.classList.toggle("active", mode === "connexion");
    ongletInscription.classList.toggle("active", mode === "inscription");
    boutonSubmit.textContent = mode === "connexion" ? t("auth_bouton_connexion") : t("auth_bouton_inscription");
    if (effacerMessage) messageZone.innerHTML = "";
  }

  function afficherEtatConnecte(user) {
    if (user) {
      form.style.display = "none";
      zoneConnecte.style.display = "block";
      zoneConnecte.innerHTML = `
        <p>${echapperHTML(t("auth_connecte_comme"))} <strong>${echapperHTML(user.email || "")}</strong></p>
        <button class="btn btn-outline" id="btn-deconnexion-page">${echapperHTML(t("auth_deconnexion"))}</button>`;
      document.getElementById("btn-deconnexion-page").addEventListener("click", () => signOut(auth));
    } else {
      form.style.display = "block";
      zoneConnecte.style.display = "none";
    }
  }

  rafraichirPageAuth = () => {
    majOnglets(false);
    afficherEtatConnecte(utilisateurCourant);
  };

  ongletConnexion.addEventListener("click", () => { mode = "connexion"; majOnglets(true); });
  ongletInscription.addEventListener("click", () => { mode = "inscription"; majOnglets(true); });
  majOnglets(true);

  onAuthStateChanged(auth, (user) => {
    utilisateurCourant = user || null;
    afficherEtatConnecte(utilisateurCourant);
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("auth-email").value.trim();
    const motDePasse = document.getElementById("auth-mdp").value;
    boutonSubmit.disabled = true;
    messageZone.innerHTML = "";

    try {
      if (mode === "connexion") {
        await signInWithEmailAndPassword(auth, email, motDePasse);
      } else {
        await createUserWithEmailAndPassword(auth, email, motDePasse);
      }
    } catch (err) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(traduireErreur(err.code))}</div>`;
    } finally {
      boutonSubmit.disabled = false;
    }
  });

  const lienOublie = document.getElementById("mdp-oublie");
  if (lienOublie) {
    lienOublie.addEventListener("click", async (e) => {
      e.preventDefault();
      const email = document.getElementById("auth-email").value.trim();
      if (!email) {
        messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(t("auth_email_requis_reset"))}</div>`;
        return;
      }
      try {
        await sendPasswordResetEmail(auth, email);
        messageZone.innerHTML = `<div class="formulaire-message succes">${echapperHTML(t("auth_reset_envoye"))}</div>`;
      } catch (err) {
        messageZone.innerHTML = `<div class="formulaire-message erreur">${echapperHTML(traduireErreur(err.code))}</div>`;
      }
    });
  }
}

/* ---------- Traduction des erreurs Firebase ---------- */

function traduireErreur(code) {
  const cles = {
    "auth/invalid-email": "auth_err_invalid_email",
    "auth/user-not-found": "auth_err_user_not_found",
    "auth/wrong-password": "auth_err_wrong_password",
    "auth/invalid-credential": "auth_err_invalid_credential",
    "auth/email-already-in-use": "auth_err_email_in_use",
    "auth/weak-password": "auth_err_weak_password",
    "auth/missing-email": "auth_email_requis_reset",
    "auth/too-many-requests": "auth_err_too_many",
    "auth/popup-blocked": "auth_err_popup_blocked",
    "auth/popup-closed-by-user": "auth_err_popup_closed",
    "auth/unauthorized-domain": "auth_err_unauthorized"
  };
  return t(cles[code] || "auth_err_defaut");
}

/* ---------- Lancement ---------- */

window.addEventListener("educapsy-langue-changee", () => {
  afficherAuthZone(utilisateurCourant);
  if (typeof rafraichirPageAuth === "function") rafraichirPageAuth();
});

document.addEventListener("DOMContentLoaded", () => {
  initAuthZone();
  initAuthPage();
  initGoogleSignIn();
});
