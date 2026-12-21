/* ============================================================
   EDUCA-PSY — newsletter-shared.js
   Utilitaires partagés entre newsletter-firebase.js et abonnement-firebase.js
   ============================================================ */

const EMAILJS_SERVICE_ID  = "service_ncxaav8";
const EMAILJS_TEMPLATE_ID = "template_qvl72nk";
const EMAILJS_PUBLIC_KEY  = "jk3i1fiiAn_HcLZf2";

const BREVO_FORM_URL = "https://84946aa1.sibforms.com/v2/serve/MUIFAPHTLJkBwJPiLKdrHzvwhNGOfA7zBsxGJRVpNSk9rc48fne8FFslchqw5GaAVXwCafzMPWlDI4ZHgQRCilJ__UQzBUApa6FvOy66y1dXKghMN0R2WqRugYxWALnMRz4E5tkAxBjJH4WOiSr7vKrlAcZC4sDGxt85a50QeuMOSuye4dPF3v3Ey7MENy76ySKKSjXUrGsuR11mbQ==";

export function echapperHTML(texte) {
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

export function idDepuisEmail(email) {
  return email.trim().toLowerCase().replace(/[^a-z0-9@._-]/g, "_");
}

function chargerEmailJS() {
  return new Promise((resolve) => {
    if (window.emailjs) { resolve(); return; }
    const script = document.createElement("script");
    script.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@4/dist/email.min.js";
    script.onload = () => { window.emailjs.init(EMAILJS_PUBLIC_KEY); resolve(); };
    script.onerror = () => { console.warn("EmailJS non chargé."); resolve(); };
    document.head.appendChild(script);
  });
}

export async function envoyerEmailBienvenue(email) {
  try {
    await chargerEmailJS();
    if (window.emailjs) {
      await window.emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, { to_email: email });
    }
  } catch (err) {
    console.warn("Erreur EmailJS (non bloquant) :", err);
  }
}

export async function ajouterDansBrevo(email) {
  try {
    const lang = window.EducaPsyI18n && typeof window.EducaPsyI18n.langue === "function"
      ? window.EducaPsyI18n.langue()
      : "fr";
    const formData = new FormData();
    formData.append("EMAIL", email);
    formData.append("email_address_check", ""); // honeypot anti-spam Brevo
    formData.append("locale", lang);

    await fetch(BREVO_FORM_URL, {
      method: "POST",
      body: formData,
      mode: "no-cors"
    });
  } catch (err) {
    console.warn("Erreur Brevo (non bloquant) :", err);
  }
}

export async function notifierInscriptionNewsletter(email) {
  await Promise.allSettled([
    envoyerEmailBienvenue(email),
    ajouterDansBrevo(email)
  ]);
}
