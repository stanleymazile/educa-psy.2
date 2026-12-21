/* ============================================================
   EDUCA-PSY — admin-firebase.js (Version corrigée, optimisée & multithème)
   ============================================================ */

import { db, auth, storage, ADMIN_EMAILS } from "./firebase-config.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-auth.js";
import {
  collection, getDocs, doc, setDoc, addDoc, deleteDoc, query, orderBy, Timestamp, updateDoc
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";
import { ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/12.17.1/firebase-storage.js";

/* ---------- Outils & Helpers ---------- */

function dateVersInput(valeur) {
  if (!valeur) return "";
  const d = valeur.toDate ? valeur.toDate() : new Date(valeur);
  if (isNaN(d.getTime())) return "";
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function normaliserCategorieArticle(categorie) {
  const norm = (categorie || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (norm === "education") return "Éducation";
  return "Psychologie";
}

function inputVersTimestamp(valeur) {
  if (!valeur) return null;
  return Timestamp.fromDate(new Date(valeur + "T00:00:00Z"));
}

function formaterDateAffichage(valeur) {
  if (!valeur) return "";
  const d = valeur.toDate ? valeur.toDate() : new Date(valeur);
  if (isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

async function televerserFichier(file, dossier) {
  const chemin = `${dossier}/${Date.now()}_${file.name}`;
  const storageRef = ref(storage, chemin);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

function echapperHTML(texte) {
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

function securiserUrl(url) {
  const brut = String(url || "").trim();
  if (!brut) return "";
  if (/^(https?:\/\/|\/(?!\/)|\.\/)/i.test(brut)) return echapperHTML(brut);
  return "";
}

/* ---------- Gestionnaire de Thème Admin ---------- */

function initThemeAdmin() {
  const btnTheme = document.getElementById("admin-theme-toggle");
  const themeActuel = localStorage.getItem("educapsy-theme") || "clair";
  
  if (themeActuel === "sombre") {
    document.documentElement.setAttribute("data-theme", "sombre");
    if (btnTheme) btnTheme.textContent = "☀️ Mode clair";
  } else {
    document.documentElement.removeAttribute("data-theme");
    if (btnTheme) btnTheme.textContent = "🌙 Mode sombre";
  }

  if (btnTheme) {
    btnTheme.addEventListener("click", () => {
      const estSombre = document.documentElement.getAttribute("data-theme") === "sombre";
      if (estSombre) {
        document.documentElement.removeAttribute("data-theme");
        localStorage.setItem("educapsy-theme", "clair");
        btnTheme.textContent = "🌙 Mode sombre";
      } else {
        document.documentElement.setAttribute("data-theme", "sombre");
        localStorage.setItem("educapsy-theme", "sombre");
        btnTheme.textContent = "☀️ Mode clair";
      }
    });
  }
}

/* ---------- Accès & Authentification ---------- */

function initAccesAdmin() {
  const verif = document.getElementById("admin-verification");
  if (!verif) return;

  onAuthStateChanged(auth, (user) => {
    const refuse = document.getElementById("admin-refuse");
    const contenu = document.getElementById("admin-contenu");
    verif.style.display = "none";

    if (user && ADMIN_EMAILS.includes(user.email)) {
      if (refuse) refuse.style.display = "none";
      if (contenu) contenu.style.display = "block";
      
      const elEmail = document.getElementById("admin-connecte-comme");
      if (elEmail) elEmail.textContent = user.email;

      rafraichirListeArticles();
      rafraichirListeEmplois();
      rafraichirMessages();
      rafraichirNewsletter();
      rafraichirTableauDeBord();
    } else {
      if (contenu) contenu.style.display = "none";
      if (refuse) refuse.style.display = "block";
    }
  });

  const btnDeco = document.getElementById("admin-deconnexion");
  if (btnDeco) btnDeco.addEventListener("click", () => signOut(auth));

  document.querySelectorAll(".admin-tab").forEach(onglet => {
    onglet.addEventListener("click", () => {
      document.querySelectorAll(".admin-tab").forEach(o => o.classList.remove("active"));
      onglet.classList.add("active");
      document.querySelectorAll(".admin-panneau").forEach(p => p.style.display = "none");
      const elPanneau = document.getElementById("panneau-" + onglet.dataset.panneau);
      if (elPanneau) elPanneau.style.display = "block";
    });
  });
}

/* ============================================================
   ARTICLES (Multilingue : FR / EN / HT / ES)
   ============================================================ */

const LANGUES = ["en", "ht", "es"];
let cacheArticles = [];
let articleEnEdition = null;

function reinitialiserFormArticle() {
  articleEnEdition = null;
  const form = document.getElementById("form-article");
  if (form) form.reset();

  const elTitreForm = document.getElementById("titre-form-article");
  if (elTitreForm) elTitreForm.textContent = "Ajouter un article";

  const elApercu = document.getElementById("article-image-actuelle");
  if (elApercu) elApercu.innerHTML = "";

  for (const lg of LANGUES) {
    const elT = document.getElementById(`article-titre-${lg}`);
    const elR = document.getElementById(`article-resume-${lg}`);
    const elC = document.getElementById(`article-contenu-${lg}`);
    if (elT) elT.value = "";
    if (elR) elR.value = "";
    if (elC) elC.value = "";
  }
}

async function autoTraduireChampsArticle(afficherStatut = true) {
  const i18n = window.EducaPsyI18n;
  if (!i18n || typeof i18n.traduireTexteAuto !== "function") return;

  const titreFr = (document.getElementById("article-titre")?.value || "").trim();
  const resumeFr = (document.getElementById("article-resume")?.value || "").trim();
  const contenuFr = (document.getElementById("article-contenu")?.value || "").trim();
  const blocsFr = contenuFr ? contenuFr.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) : [];
  const btn = document.getElementById("btn-auto-trad-article");
  const messageZone = document.getElementById("article-form-message");

  if (!titreFr && !resumeFr && !blocsFr.length) return;

  if (btn) btn.disabled = true;
  if (afficherStatut && messageZone) {
    messageZone.innerHTML = `<div class="formulaire-message">Traduction automatique en cours (EN · HT · ES)…</div>`;
  }

  try {
    await Promise.all(LANGUES.map(async (lg) => {
      const elT = document.getElementById(`article-titre-${lg}`);
      const elR = document.getElementById(`article-resume-${lg}`);
      const elC = document.getElementById(`article-contenu-${lg}`);

      if (elT && !elT.value.trim() && titreFr) {
        elT.value = await i18n.traduireTexteAuto(titreFr, lg, "fr");
      }
      if (elR && !elR.value.trim() && resumeFr) {
        elR.value = await i18n.traduireTexteAuto(resumeFr, lg, "fr");
      }
      if (elC && !elC.value.trim() && blocsFr.length && typeof i18n.traduireBlocsAuto === "function") {
        const traduits = await i18n.traduireBlocsAuto(blocsFr, lg, "fr");
        if (Array.isArray(traduits) && traduits.length) {
          elC.value = traduits.join("\n\n");
        }
      }
    }));

    if (afficherStatut && messageZone) {
      messageZone.innerHTML = `<div class="formulaire-message succes">Traductions automatiques générées dans les champs vides.</div>`;
    }
  } catch (err) {
    console.warn("Traduction automatique article :", err);
    if (afficherStatut && messageZone) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">Traduction automatique partielle ou indisponible.</div>`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function remplirFormArticle(a) {
  articleEnEdition = a.id;

  const elTitre = document.getElementById("article-titre");
  const elCat = document.getElementById("article-categorie");
  const elAuteur = document.getElementById("article-auteur");
  const elDate = document.getElementById("article-date");
  const elResume = document.getElementById("article-resume");
  const elContenu = document.getElementById("article-contenu");
  const elImg = document.getElementById("article-image");
  const elALaUne = document.getElementById("article-alaune");

  if (elTitre) elTitre.value = a.titre || "";
  if (elCat) elCat.value = normaliserCategorieArticle(a.categorie);
  if (elAuteur) elAuteur.value = a.auteur || "Équipe Educa-Psy";
  if (elDate) elDate.value = dateVersInput(a.date);
  if (elResume) elResume.value = a.resume || "";
  if (elContenu) elContenu.value = Array.isArray(a.contenu) ? a.contenu.join("\n\n") : (a.contenu || "");
  if (elImg) elImg.value = a.image || "";
  if (elALaUne) elALaUne.checked = !!a.aLaUne;

  for (const lg of LANGUES) {
    const elT = document.getElementById(`article-titre-${lg}`);
    const elR = document.getElementById(`article-resume-${lg}`);
    const elC = document.getElementById(`article-contenu-${lg}`);

    if (elT) elT.value = a[`titre_${lg}`] || "";
    if (elR) elR.value = a[`resume_${lg}`] || "";
    if (elC) elC.value = Array.isArray(a[`contenu_${lg}`]) ? a[`contenu_${lg}`].join("\n\n") : (a[`contenu_${lg}`] || "");
  }

  const elTitreForm = document.getElementById("titre-form-article");
  if (elTitreForm) elTitreForm.textContent = "Modifier l'article";

  const elApercu = document.getElementById("article-image-actuelle");
  if (elApercu) {
    elApercu.innerHTML = a.image
      ? `<div class="admin-apercu-actuel"><img src="${securiserUrl(a.image)}" alt=""><span>Image actuelle — un nouvel envoi la remplacera</span></div>`
      : "";
  }

  const form = document.getElementById("form-article");
  if (form) form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function rafraichirListeArticles() {
  const zone = document.getElementById("liste-articles");
  if (!zone) return;
  zone.innerHTML = "Chargement…";
  try {
    const snap = await getDocs(query(collection(db, "articles"), orderBy("date", "desc")));
    cacheArticles = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    zone.innerHTML = cacheArticles.map(a => `
      <div class="admin-liste-item">
        <div>
          <div class="admin-liste-item-titre">${echapperHTML(a.titre) || "(sans titre)"}</div>
          <div class="admin-liste-item-meta">${echapperHTML(normaliserCategorieArticle(a.categorie))} · ${formaterDateAffichage(a.date)}${a.aLaUne ? " · À la une" : ""}${LANGUES.filter(lg => a[`titre_${lg}`]).map(lg => ` · ${lg.toUpperCase()}✓`).join("")}</div>
        </div>
        <div class="admin-liste-actions">
          <button type="button" data-id="${echapperHTML(a.id)}" class="btn-modif-art">Modifier</button>
          <button type="button" data-id="${echapperHTML(a.id)}" class="supprimer btn-suppr-art">Supprimer</button>
        </div>
      </div>`).join("") || `<p class="empty-msg">Aucun article pour le moment.</p>`;

    zone.querySelectorAll(".btn-modif-art").forEach(b =>
      b.addEventListener("click", () => remplirFormArticle(cacheArticles.find(a => a.id === b.dataset.id))));
    zone.querySelectorAll(".btn-suppr-art").forEach(b =>
      b.addEventListener("click", () => supprimerArticle(b.dataset.id)));
  } catch (err) {
    console.error("Erreur chargement articles :", err);
    zone.innerHTML = `<p class="empty-msg">Erreur de chargement : ${echapperHTML(err.message)}</p>`;
  }
}

async function supprimerArticle(id) {
  if (!confirm("Supprimer définitivement cet article ?")) return;
  await deleteDoc(doc(db, "articles", id));
  if (articleEnEdition === id) reinitialiserFormArticle();
  await rafraichirListeArticles();
}

async function enregistrerArticle(e) {
  e.preventDefault();
  const bouton = document.getElementById("article-submit");
  const messageZone = document.getElementById("article-form-message");
  if (bouton) bouton.disabled = true;
  if (messageZone) messageZone.innerHTML = "";

  try {
    const elImg = document.getElementById("article-image");
    const elFichier = document.getElementById("article-image-fichier");
    let imageUrl = elImg ? elImg.value.trim() : "";

    if (elFichier && elFichier.files[0]) {
      imageUrl = await televerserFichier(elFichier.files[0], "articles");
    } else if (!imageUrl && articleEnEdition) {
      const artExistant = cacheArticles.find(a => a.id === articleEnEdition);
      if (artExistant && artExistant.image) imageUrl = artExistant.image;
    }

    const elContenu = document.getElementById("article-contenu");
    const contenu = elContenu
      ? elContenu.value.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
      : [];

    const elTitre = document.getElementById("article-titre");
    const titre = elTitre ? elTitre.value.trim() : "";

    if (!titre || !contenu.length) throw new Error("Le titre principal et le contenu sont obligatoires.");

    const elCat = document.getElementById("article-categorie");
    const elAuteur = document.getElementById("article-auteur");
    const elDate = document.getElementById("article-date");
    const elResume = document.getElementById("article-resume");
    const elALaUne = document.getElementById("article-alaune");

    const donnees = {
      titre,
      categorie: normaliserCategorieArticle(elCat ? elCat.value : "Éducation"),
      auteur: elAuteur && elAuteur.value.trim() ? elAuteur.value.trim() : "Équipe Educa-Psy",
      date: elDate ? inputVersTimestamp(elDate.value) || Timestamp.now() : Timestamp.now(),
      resume: elResume ? elResume.value.trim() : "",
      contenu,
      aLaUne: elALaUne ? elALaUne.checked : false
    };

    if (imageUrl) donnees.image = imageUrl;

    try {
      await autoTraduireChampsArticle(false);
    } catch (_) {}

    for (const lg of LANGUES) {
      const elT = document.getElementById(`article-titre-${lg}`);
      const elR = document.getElementById(`article-resume-${lg}`);
      const elC = document.getElementById(`article-contenu-${lg}`);

      const t = elT ? elT.value.trim() : "";
      const r = elR ? elR.value.trim() : "";
      const c = elC ? elC.value.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) : [];

      if (t) donnees[`titre_${lg}`] = t;
      if (r) donnees[`resume_${lg}`] = r;
      if (c.length) donnees[`contenu_${lg}`] = c;
    }

    if (articleEnEdition) {
      await setDoc(doc(db, "articles", articleEnEdition), donnees, { merge: true });
    } else {
      await addDoc(collection(db, "articles"), donnees);
    }

    if (messageZone) messageZone.innerHTML = `<div class="formulaire-message succes">Article enregistré avec succès.</div>`;
    reinitialiserFormArticle();
    await rafraichirListeArticles();
  } catch (err) {
    console.error("Erreur enregistrement article :", err);
    if (messageZone) messageZone.innerHTML = `<div class="formulaire-message erreur">Erreur : ${echapperHTML(err.message)}</div>`;
  } finally {
    if (bouton) bouton.disabled = false;
  }
}

/* ============================================================
   RUBRIQUES (Collection Firestore "emplois" : Annonces / Insolite / Bon à savoir)
   ============================================================ */

let cacheEmplois = [];
let emploiEnEdition = null;

function reinitialiserFormEmploi() {
  emploiEnEdition = null;
  const form = document.getElementById("form-emploi");
  if (form) form.reset();

  const elTitreForm = document.getElementById("titre-form-emploi");
  if (elTitreForm) elTitreForm.textContent = "Ajouter une fiche Rubriques";

  const elPdfActuel = document.getElementById("emploi-pdf-actuel");
  if (elPdfActuel) elPdfActuel.innerHTML = "";

  for (const lg of LANGUES) {
    const elT = document.getElementById(`emploi-titre-${lg}`);
    const elL = document.getElementById(`emploi-lieu-${lg}`);
    const elR = document.getElementById(`emploi-resume-${lg}`);
    const elD = document.getElementById(`emploi-description-${lg}`);
    if (elT) elT.value = "";
    if (elL) elL.value = "";
    if (elR) elR.value = "";
    if (elD) elD.value = "";
  }
}

async function autoTraduireChampsEmploi(afficherStatut = true) {
  const i18n = window.EducaPsyI18n;
  if (!i18n || typeof i18n.traduireTexteAuto !== "function") return;

  const titreFr = (document.getElementById("emploi-titre")?.value || "").trim();
  const lieuFr = (document.getElementById("emploi-lieu")?.value || "").trim();
  const resumeFr = (document.getElementById("emploi-resume")?.value || "").trim();
  const descFr = (document.getElementById("emploi-description")?.value || "").trim();
  const blocsFr = descFr ? descFr.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean) : [];
  const btn = document.getElementById("btn-auto-trad-emploi");
  const messageZone = document.getElementById("emploi-form-message");

  if (!titreFr && !lieuFr && !resumeFr && !blocsFr.length) return;

  if (btn) btn.disabled = true;
  if (afficherStatut && messageZone) {
    messageZone.innerHTML = `<div class="formulaire-message">Traduction automatique en cours (EN · HT · ES)…</div>`;
  }

  try {
    await Promise.all(LANGUES.map(async (lg) => {
      const elT = document.getElementById(`emploi-titre-${lg}`);
      const elL = document.getElementById(`emploi-lieu-${lg}`);
      const elR = document.getElementById(`emploi-resume-${lg}`);
      const elD = document.getElementById(`emploi-description-${lg}`);

      if (elT && !elT.value.trim() && titreFr) {
        elT.value = await i18n.traduireTexteAuto(titreFr, lg, "fr");
      }
      if (elL && !elL.value.trim() && lieuFr) {
        elL.value = await i18n.traduireTexteAuto(lieuFr, lg, "fr");
      }
      if (elR && !elR.value.trim() && resumeFr) {
        elR.value = await i18n.traduireTexteAuto(resumeFr, lg, "fr");
      }
      if (elD && !elD.value.trim() && blocsFr.length && typeof i18n.traduireBlocsAuto === "function") {
        const traduits = await i18n.traduireBlocsAuto(blocsFr, lg, "fr");
        if (Array.isArray(traduits) && traduits.length) {
          elD.value = traduits.join("\n\n");
        }
      }
    }));

    if (afficherStatut && messageZone) {
      messageZone.innerHTML = `<div class="formulaire-message succes">Traductions automatiques générées dans les champs vides.</div>`;
    }
  } catch (err) {
    console.warn("Traduction automatique Rubriques :", err);
    if (afficherStatut && messageZone) {
      messageZone.innerHTML = `<div class="formulaire-message erreur">Traduction automatique partielle ou indisponible.</div>`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

function remplirFormEmploi(o) {
  emploiEnEdition = o.id;

  const elTitre = document.getElementById("emploi-titre");
  const elType = document.getElementById("emploi-type");
  const elOrg = document.getElementById("emploi-organisation");
  const elLieu = document.getElementById("emploi-lieu");
  const elDateLimite = document.getElementById("emploi-datelimite");
  const elResume = document.getElementById("emploi-resume");
  const elDesc = document.getElementById("emploi-description");
  const elLien = document.getElementById("emploi-lien");

  if (elTitre) elTitre.value = o.titre || "";
  if (elType) {
    const brut = (o.type || "Insolite").trim();
    const typeVal = brut.toLowerCase() === "savoir" ? "Bon à savoir" : brut;
    const existeOption = Array.from(elType.options).some(opt => opt.value === typeVal);
    if (!existeOption && typeVal) {
      const opt = document.createElement("option");
      opt.value = typeVal;
      opt.textContent = typeVal;
      elType.appendChild(opt);
    }
    elType.value = typeVal;
  }
  if (elOrg) elOrg.value = o.organisation || "";
  if (elLieu) elLieu.value = o.lieu || "";
  if (elDateLimite) elDateLimite.value = dateVersInput(o.dateLimite);
  if (elResume) elResume.value = o.resume || "";
  if (elDesc) elDesc.value = Array.isArray(o.description) ? o.description.join("\n\n") : (o.description || "");
  if (elLien) elLien.value = o.lien || "";

  for (const lg of LANGUES) {
    const elT = document.getElementById(`emploi-titre-${lg}`);
    const elL = document.getElementById(`emploi-lieu-${lg}`);
    const elR = document.getElementById(`emploi-resume-${lg}`);
    const elD = document.getElementById(`emploi-description-${lg}`);
    if (elT) elT.value = o[`titre_${lg}`] || "";
    if (elL) elL.value = o[`lieu_${lg}`] || "";
    if (elR) elR.value = o[`resume_${lg}`] || "";
    if (elD) elD.value = Array.isArray(o[`description_${lg}`]) ? o[`description_${lg}`].join("\n\n") : (o[`description_${lg}`] || "");
  }

  const elTitreForm = document.getElementById("titre-form-emploi");
  if (elTitreForm) elTitreForm.textContent = "Modifier la fiche Rubriques";

  const elPdfActuel = document.getElementById("emploi-pdf-actuel");
  if (elPdfActuel) {
    elPdfActuel.innerHTML = o.pdfUrl
      ? `<div class="admin-apercu-actuel"><a href="${echapperHTML(o.pdfUrl)}" target="_blank" rel="noopener">📄 ${echapperHTML(o.pdfNom || "Document PDF actuel")}</a> — un nouvel envoi le remplacera</div>`
      : "";
  }

  const form = document.getElementById("form-emploi");
  if (form) form.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function rafraichirListeEmplois() {
  const zone = document.getElementById("liste-emplois");
  if (!zone) return;
  zone.innerHTML = "Chargement…";
  try {
    const snap = await getDocs(query(collection(db, "emplois"), orderBy("datePublication", "desc")));
    cacheEmplois = snap.docs.map(d => ({ id: d.id, ...d.data() }));

    zone.innerHTML = cacheEmplois.map(o => `
      <div class="admin-liste-item">
        <div>
          <div class="admin-liste-item-titre">${echapperHTML(o.titre) || "(sans titre)"}</div>
          <div class="admin-liste-item-meta">${echapperHTML(o.type === "Savoir" || !o.type ? "Bon à savoir" : o.type)}${o.organisation ? " · " + echapperHTML(o.organisation) : ""}${o.lieu ? " · " + echapperHTML(o.lieu) : ""} · ${formaterDateAffichage(o.datePublication)}</div>
        </div>
        <div class="admin-liste-actions">
          <button type="button" data-id="${echapperHTML(o.id)}" class="btn-modif-emp">Modifier</button>
          <button type="button" data-id="${echapperHTML(o.id)}" class="supprimer btn-suppr-emp">Supprimer</button>
        </div>
      </div>`).join("") || `<p class="empty-msg">Aucune fiche Rubriques pour le moment.</p>`;

    zone.querySelectorAll(".btn-modif-emp").forEach(b =>
      b.addEventListener("click", () => remplirFormEmploi(cacheEmplois.find(o => o.id === b.dataset.id))));
    zone.querySelectorAll(".btn-suppr-emp").forEach(b =>
      b.addEventListener("click", () => supprimerEmploi(b.dataset.id)));
  } catch (err) {
    console.error("Erreur chargement Rubriques :", err);
    zone.innerHTML = `<p class="empty-msg">Erreur de chargement : ${echapperHTML(err.message)}</p>`;
  }
}

async function supprimerEmploi(id) {
  if (!confirm("Supprimer définitivement cette fiche Rubriques ?")) return;
  await deleteDoc(doc(db, "emplois", id));
  if (emploiEnEdition === id) reinitialiserFormEmploi();
  await rafraichirListeEmplois();
}

async function enregistrerEmploi(e) {
  e.preventDefault();
  const bouton = document.getElementById("emploi-submit");
  const messageZone = document.getElementById("emploi-form-message");
  if (bouton) bouton.disabled = true;
  if (messageZone) messageZone.innerHTML = "";

  try {
    const elTitre = document.getElementById("emploi-titre");
    const elType = document.getElementById("emploi-type");
    const elOrg = document.getElementById("emploi-organisation");
    const elLieu = document.getElementById("emploi-lieu");
    const elDateLimite = document.getElementById("emploi-datelimite");
    const elResume = document.getElementById("emploi-resume");
    const elDesc = document.getElementById("emploi-description");
    const elLien = document.getElementById("emploi-lien");
    const elPdf = document.getElementById("emploi-pdf-fichier");

    const titre = elTitre ? elTitre.value.trim() : "";
    const description = elDesc ? elDesc.value.trim() : "";

    if (!titre || !description) throw new Error("Le titre et le contenu détaillé sont obligatoires.");

    const existant = emploiEnEdition ? cacheEmplois.find(o => o.id === emploiEnEdition) : null;
    let pdfUrl = existant?.pdfUrl || "";
    let pdfNom = existant?.pdfNom || "";

    if (elPdf && elPdf.files[0]) {
      const fichier = elPdf.files[0];
      pdfUrl = await televerserFichier(fichier, "emplois");
      pdfNom = fichier.name;
    }

    const donnees = {
      titre,
      type: elType ? elType.value : "Insolite",
      organisation: elOrg ? elOrg.value.trim() : "",
      lieu: elLieu ? elLieu.value.trim() : "",
      dateLimite: elDateLimite && elDateLimite.value ? inputVersTimestamp(elDateLimite.value) : null,
      resume: elResume ? elResume.value.trim() : "",
      description,
      lien: elLien ? elLien.value.trim() : "",
      datePublication: existant?.datePublication || Timestamp.now()
    };

    if (pdfUrl) {
      donnees.pdfUrl = pdfUrl;
      donnees.pdfNom = pdfNom;
    }

    try {
      await autoTraduireChampsEmploi(false);
    } catch (_) {}

    for (const lg of LANGUES) {
      const elT = document.getElementById(`emploi-titre-${lg}`);
      const elL = document.getElementById(`emploi-lieu-${lg}`);
      const elR = document.getElementById(`emploi-resume-${lg}`);
      const elD = document.getElementById(`emploi-description-${lg}`);

      const t = elT ? elT.value.trim() : "";
      const l = elL ? elL.value.trim() : "";
      const r = elR ? elR.value.trim() : "";
      const d = elD ? elD.value.trim() : "";

      if (t) donnees[`titre_${lg}`] = t;
      if (l) donnees[`lieu_${lg}`] = l;
      if (r) donnees[`resume_${lg}`] = r;
      if (d) donnees[`description_${lg}`] = d;
    }

    if (emploiEnEdition) {
      await setDoc(doc(db, "emplois", emploiEnEdition), donnees, { merge: true });
    } else {
      await addDoc(collection(db, "emplois"), donnees);
    }

    if (messageZone) messageZone.innerHTML = `<div class="formulaire-message succes">Fiche Rubriques enregistrée avec succès.</div>`;
    reinitialiserFormEmploi();
    await rafraichirListeEmplois();
  } catch (err) {
    console.error("Erreur enregistrement Rubriques :", err);
    if (messageZone) messageZone.innerHTML = `<div class="formulaire-message erreur">Erreur : ${echapperHTML(err.message)}</div>`;
  } finally {
    if (bouton) bouton.disabled = false;
  }
}

/* ============================================================
   MESSAGES & NEWSLETTER
   ============================================================ */

async function rafraichirMessages() {
  const zone = document.getElementById("liste-messages");
  if (!zone) return;
  try {
    const snap = await getDocs(query(collection(db, "messages"), orderBy("date", "desc")));
    const messages = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    zone.innerHTML = messages.map(m => {
      const badge = m.repondu
        ? `<span class="msg-badge repondu">Répondu${m.dateReponse ? " le " + formaterDateAffichage(m.dateReponse) : ""}</span>`
        : (m.lu ? `<span class="msg-badge lu">Lu</span>` : `<span class="msg-badge attente">En attente</span>`);
      const boutons = [];
      if (!m.repondu) boutons.push(`<button type="button" class="util-btn" data-action="repondu" data-id="${echapperHTML(m.id)}">Marquer comme répondu</button>`);
      if (!m.lu && !m.repondu) boutons.push(`<button type="button" class="util-btn" data-action="lu" data-id="${echapperHTML(m.id)}">Marquer comme lu</button>`);
      return `
      <div class="admin-liste-item">
        <div>
          <div class="admin-liste-item-titre">${echapperHTML(m.nom)} — ${echapperHTML(m.email)}${badge}</div>
          <div class="admin-liste-item-meta">${echapperHTML(m.sujet) || "(sans sujet)"} · ${formaterDateAffichage(m.date)}</div>
          <p style="font-family:var(--police-lecture); margin-top:4px;">${echapperHTML(m.message)}</p>
          ${boutons.length ? `<div class="msg-actions">${boutons.join("")}</div>` : ""}
        </div>
      </div>`;
    }).join("") || `<p class="empty-msg">Aucun message.</p>`;
  } catch (err) {
    console.error("Erreur chargement messages :", err);
    zone.innerHTML = `<p class="empty-msg">Erreur de chargement : ${echapperHTML(err.message)}</p>`;
  }
}

async function marquerMessage(id, action) {
  const msgZone = document.getElementById("messages-form-message");
  if (msgZone) msgZone.innerHTML = "";
  try {
    const maj = action === "repondu"
      ? { repondu: true, lu: true, dateReponse: Timestamp.now() }
      : { lu: true };
    await updateDoc(doc(db, "messages", id), maj);
    rafraichirMessages();
    rafraichirTableauDeBord();
  } catch (err) {
    console.error("Erreur marquage message :", err);
    if (msgZone) {
      msgZone.innerHTML = `<div class="formulaire-message erreur">Impossible de mettre à jour ce message : ${echapperHTML(err.message)}</div>`;
    }
  }
}

async function rafraichirTableauDeBord() {
  if (!document.getElementById("tableau-de-bord")) return;
  const definir = (id, valeur) => { const el = document.getElementById(id); if (el) el.textContent = valeur; };
  try {
    const [snapArticles, snapEmplois, snapMessages, snapNewsletter] = await Promise.all([
      getDocs(collection(db, "articles")),
      getDocs(collection(db, "emplois")),
      getDocs(collection(db, "messages")),
      getDocs(collection(db, "newsletter"))
    ]);
    const messages = snapMessages.docs.map(d => d.data());
    definir("tdb-messages-total", messages.length);
    definir("tdb-messages-attente", messages.filter(m => !m.repondu).length);
    definir("tdb-articles", snapArticles.size);
    definir("tdb-fiches", snapEmplois.size);
    definir("tdb-abonnes", snapNewsletter.docs.map(d => d.data()).filter(a => a.actif !== false).length);
  } catch (err) {
    console.error("Erreur tableau de bord :", err);
  }
}

async function rafraichirNewsletter() {
  const zone = document.getElementById("liste-newsletter");
  if (!zone) return;
  try {
    const snap = await getDocs(query(collection(db, "newsletter"), orderBy("date", "desc")));
    const tous = snap.docs.map(d => d.data());
    const actifs = tous.filter(a => a.actif !== false);

    zone.innerHTML = `<p class="formulaire-note">${actifs.length} abonné(e)(s) actif(s)</p>` +
      (actifs.map(a => `<div class="admin-liste-item"><div class="admin-liste-item-titre">${echapperHTML(a.email)}</div></div>`).join("")
      || `<p class="empty-msg">Aucun abonné actif.</p>`);
  } catch (err) {
    console.error("Erreur chargement newsletter :", err);
    zone.innerHTML = `<p class="empty-msg">Erreur de chargement : ${echapperHTML(err.message)}</p>`;
  }
}

/* ---------- Initialisation au chargement de la page ---------- */

document.addEventListener("DOMContentLoaded", () => {
  initThemeAdmin();
  initAccesAdmin();

  const formArticle = document.getElementById("form-article");
  if (formArticle) formArticle.addEventListener("submit", enregistrerArticle);

  const btnAutoTradArticle = document.getElementById("btn-auto-trad-article");
  if (btnAutoTradArticle) btnAutoTradArticle.addEventListener("click", () => autoTraduireChampsArticle(true));

  const annulerArticle = document.getElementById("annuler-article");
  if (annulerArticle) annulerArticle.addEventListener("click", reinitialiserFormArticle);

  const formEmploi = document.getElementById("form-emploi");
  if (formEmploi) formEmploi.addEventListener("submit", enregistrerEmploi);

  const btnAutoTradEmploi = document.getElementById("btn-auto-trad-emploi");
  if (btnAutoTradEmploi) btnAutoTradEmploi.addEventListener("click", () => autoTraduireChampsEmploi(true));

  const annulerEmploi = document.getElementById("annuler-emploi");
  if (annulerEmploi) annulerEmploi.addEventListener("click", reinitialiserFormEmploi);

  const zoneMessages = document.getElementById("liste-messages");
  if (zoneMessages) zoneMessages.addEventListener("click", (e) => {
    const bouton = e.target.closest("button[data-action][data-id]");
    if (bouton) marquerMessage(bouton.dataset.id, bouton.dataset.action);
  });
});

