/* ============================================================
   EDUCA-PSY — interface.js
   ============================================================
   Comportements communs à toutes les pages : mode sombre,
   menu mobile, sous-menus, filtres horizontaux, détection
   automatique de la langue, traductions UI et aide à la
   traduction automatique des contenus.
   ============================================================ */

const LANGUES_SUPPORTEES = ["fr", "en", "ht", "es"];

const MOIS_PAR_LANGUE = {
  fr: ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
  ht: ["janvye", "fevriye", "mas", "avril", "me", "jen", "jiyè", "out", "septanm", "oktòb", "novanm", "desanm"],
  es: ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
};

const JOURS_PAR_LANGUE = {
  fr: ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"],
  en: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
  ht: ["dimanch", "lendi", "madi", "mèkredi", "jedi", "vandredi", "samdi"],
  es: ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"]
};

const PAGES_UTILITAIRES_RACINE = new Set([
  "a-propos.html",
  "contact.html",
  "connexion.html",
  "abonnement.html",
  "desabonnement.html",
  "politique-de-confidentialite.html",
  "article.html",
  "emploi.html"
]);

const PAGES_LISTES_LOCALISEES = new Set([
  "index.html",
  "articles.html",
  "emplois.html",
  "stanley-mazile.html"
]);

const PAGES_FR_UNIQUEMENT = new Set([
  "6-reflexes-mieux-gerer-stress.html",
  "6-habitudes-enfant-mieux-apprendre.html",
  "bon-a-savoir-biais-cognitifs.html"
]);

function normaliserCodeLangue(code) {
  if (!code || typeof code !== "string") return "";
  const bas = code.toLowerCase().trim().split(/[-_]/)[0];
  if (bas === "kr") return "ht";
  return LANGUES_SUPPORTEES.includes(bas) ? bas : "";
}

function langueDepuisChemin(pathname = window.location.pathname) {
  const m = String(pathname || "").match(/^\/(en|ht|es)(\/|$)/i);
  return m ? m[1].toLowerCase() : "";
}

function estRobotIndexation() {
  const ua = typeof navigator !== "undefined" ? (navigator.userAgent || "") : "";
  return /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|twitterbot|linkedinbot|googlebot|yandex|baidu|duckduckbot|applebot|semrush|ahrefs|lighthouse/i.test(ua);
}

function detecterLangueNavigateur() {
  if (typeof navigator === "undefined") return "fr";
  const prefs = Array.isArray(navigator.languages) && navigator.languages.length
    ? navigator.languages
    : [navigator.language || navigator.userLanguage || "fr"];
  for (const pref of prefs) {
    const code = normaliserCodeLangue(pref);
    if (code) return code;
  }
  return "fr";
}

function langueActuelle() {
  const pathLang = langueDepuisChemin();
  if (pathLang) return pathLang;
  try {
    const params = new URLSearchParams(window.location.search);
    const paramLang = normaliserCodeLangue(params.get("lang"));
    if (paramLang) return paramLang;
    const saved = normaliserCodeLangue(localStorage.getItem("educapsy-langue"));
    if (saved) return saved;
  } catch (_) {}
  const docLang = normaliserCodeLangue(document.documentElement.lang);
  return docLang || "fr";
}

function formaterDate(valeur, langue) {
  if (!valeur) return "";
  const l = normaliserCodeLangue(langue) || langueActuelle();
  const d = valeur && valeur.toDate ? valeur.toDate() : new Date(valeur);
  if (isNaN(d.getTime())) return "";
  const jour = d.getUTCDate();
  const mois = (MOIS_PAR_LANGUE[l] || MOIS_PAR_LANGUE.fr)[d.getUTCMonth()];
  const annee = d.getUTCFullYear();
  if (l === "en") return `${mois} ${jour}, ${annee}`;
  if (l === "es") return `${jour} de ${mois} de ${annee}`;
  return `${jour} ${mois} ${annee}`;
}

function formaterDateComplete(date, langue) {
  const l = normaliserCodeLangue(langue) || "fr";
  const d = date instanceof Date ? date : new Date(date);
  if (isNaN(d.getTime())) return "";
  const nomJour = (JOURS_PAR_LANGUE[l] || JOURS_PAR_LANGUE.fr)[d.getDay()];
  const numJour = d.getDate();
  const mois = (MOIS_PAR_LANGUE[l] || MOIS_PAR_LANGUE.fr)[d.getMonth()];
  const annee = d.getFullYear();
  let txt;
  if (l === "en") txt = `${nomJour}, ${mois} ${numJour}, ${annee}`;
  else if (l === "es") txt = `${nomJour}, ${numJour} de ${mois} de ${annee}`;
  else txt = `${nomJour} ${numJour} ${mois} ${annee}`;
  return txt.charAt(0).toUpperCase() + txt.slice(1);
}

/* ---------- En-tête / pied de page (date + année) ---------- */

function initEnteteEtPied(langue = "fr") {
  const dateEl = document.getElementById("today-date");
  if (dateEl) {
    dateEl.textContent = formaterDateComplete(new Date(), langue);
  }
  const yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = new Date().getFullYear();
}

/* ---------- Mode sombre ---------- */

let appliquerThemeActuel = null;

function initTheme() {
  const bouton = document.getElementById("theme-toggle");
  let enregistre = null;
  try { enregistre = localStorage.getItem("educapsy-theme"); } catch (_) {}
  const systeme = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "sombre" : "clair";
  let theme = enregistre || systeme;

  function appliquer(t) {
    theme = t;
    if (t === "sombre") document.documentElement.setAttribute("data-theme", "sombre");
    else document.documentElement.removeAttribute("data-theme");

    if (bouton) {
      const svgSoleil = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`;
      const svgLune = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`;

      const labelSoleil = window.EducaPsyI18n ? window.EducaPsyI18n.texte("theme_clair") : "Clair";
      const labelLune = window.EducaPsyI18n ? window.EducaPsyI18n.texte("theme_sombre") : "Sombre";

      bouton.innerHTML = t === "sombre"
        ? `${svgSoleil}<span class="label">${labelSoleil}</span>`
        : `${svgLune}<span class="label">${labelLune}</span>`;
    }
    try { localStorage.setItem("educapsy-theme", t); } catch (_) {}
  }

  appliquerThemeActuel = () => appliquer(theme);
  appliquer(theme);
  if (bouton) {
    bouton.addEventListener("click", () => appliquer(theme === "sombre" ? "clair" : "sombre"));
  }
}

/* ---------- Sous-menus de navigation ---------- */

function initSousMenus() {
  document.querySelectorAll(".nav-dropdown-toggle").forEach(bouton => {
    bouton.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const parent = bouton.closest(".nav-dropdown");
      const etaitOuvert = parent.classList.contains("ouvert");

      document.querySelectorAll(".nav-dropdown.ouvert").forEach(d => {
        d.classList.remove("ouvert");
        const toggle = d.querySelector(".nav-dropdown-toggle");
        if (toggle) toggle.setAttribute("aria-expanded", "false");
      });

      if (!etaitOuvert) {
        parent.classList.add("ouvert");
        bouton.setAttribute("aria-expanded", "true");
      }
    });
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest(".nav-dropdown")) {
      document.querySelectorAll(".nav-dropdown.ouvert").forEach(d => {
        d.classList.remove("ouvert");
        const toggle = d.querySelector(".nav-dropdown-toggle");
        if (toggle) toggle.setAttribute("aria-expanded", "false");
      });
    }
  });
}

/* ---------- Menu mobile ---------- */

function initMenuMobile() {
  const bouton = document.getElementById("nav-toggle");
  const liens = document.getElementById("nav-links");
  if (!bouton || !liens) return;

  bouton.addEventListener("click", () => {
    const ouvert = liens.classList.toggle("ouvert");
    bouton.setAttribute("aria-expanded", ouvert ? "true" : "false");
  });

  liens.querySelectorAll("a").forEach(a => {
    a.addEventListener("click", () => liens.classList.remove("ouvert"));
  });

  document.addEventListener("click", (e) => {
    if (liens.classList.contains("ouvert") && !liens.contains(e.target) && e.target !== bouton) {
      liens.classList.remove("ouvert");
      bouton.setAttribute("aria-expanded", "false");
    }
  });
}

/* ---------- Sélection et défilement des filtres horizontaux ---------- */

function initFiltresCategories() {
  const tabs = document.querySelectorAll(".filter-tab");
  if (!tabs.length) return;

  tabs.forEach(tab => {
    tab.addEventListener("click", () => {
      tabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      tab.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      const categorie = tab.dataset.cat || tab.dataset.category || tab.dataset.filter;
      if (categorie && typeof window.filtrerArticles === "function") {
        window.filtrerArticles(categorie);
      }
    });
  });
}

/* ---------- Dictionnaires de traduction (FR / EN / HT / ES) ---------- */

const TRADUCTIONS = {
  fr: {
    tagline: "Éducation · Psychologie",
    theme_clair: "Clair",
    theme_sombre: "Sombre",
    skip_to_content: "Aller au contenu principal",
    menu_toggle_aria: "Ouvrir le menu",
    search_aria: "Rechercher",
    newsletter_aria: "Newsletter",
    lang_select_aria: "Choisir la langue",
    theme_toggle_aria: "Basculer le thème",
    nav_accueil: "Accueil",
    nav_actualites: "Actualités",
    site_information: "Site d'information",
    nav_newsletter: "Newsletter",
    nav_articles: "Articles",
    nav_education: "Éducation",
    nav_psychologie: "Psychologie",
    nav_bon_a_savoir: "Rubriques",
    nav_admin: "Admin",
    type_annonces: "Annonces",
    type_insolite: "Insolite",
    type_savoir: "Bon à savoir",
    nav_apropos: "À propos",
    nav_contact: "Contact",
    a_la_une: "À la une",
    tous: "Tous",
    articles_recents_titre: "Articles récents",
    voir_tous_articles_fleche: "Voir tous les articles →",
    tous_articles_titre: "Tous les articles",
    recherche_articles_placeholder: "Rechercher un article…",
    recherche_articles_aria: "Rechercher un article",
    bon_a_savoir_titre: "Rubriques",
    rubriques_soustitre: "Annonces, faits insolites et informations « bon à savoir » en éducation, psychologie et santé mentale.",
    recherche_rubriques_placeholder: "Rechercher dans Rubriques…",
    recherche_rubriques_aria: "Rechercher dans Rubriques",
    voir_bon_a_savoir: "Voir tout →",
    voir_plus: "Voir plus →",
    lire_bon_a_savoir: "Lire la fiche →",
    lire_la_suite: "Lire la suite →",
    lire_article: "Lire l'article →",
    temps_lecture_suffixe: "min de lecture",
    auteur_role_pub: "Educa-Psy · Publication",
    auteur_equipe: "Équipe Educa-Psy",
    rubriques_prefix: "Rubriques · ",
    rubriques_similaires: "À découvrir aussi dans Rubriques",
    partager_article: "Partager cet article :",
    partager_fiche: "Partager cette fiche :",
    copier_lien: "Copier le lien",
    copier_court: "Copier",
    lien_copie: "✓ Copié !",
    lien_pret: "Lien prêt",
    en_savoir_plus: "En savoir plus ↗",
    telecharger_pdf: "Télécharger le PDF",
    sources_liens_utiles: "Sources et liens utiles",
    sources_references: "Sources et références documentaires",
    source_documentaire: "Source documentaire",
    source_scientifique: "Source scientifique",
    articles_similaires: "Articles similaires",
    voir_tous_articles: "Voir tous les articles",
    cta_titre: "Besoin d'accompagnement ?",
    cta_description: "Educa-Psy vous accompagne avec des services spécialisés adaptés à vos besoins :",
    cta_service_psychologie: "Psychologie",
    cta_service_education: "Éducation",
    cta_service_accompagnement: "Accompagnement",
    cta_bouton_contact: "Contacter Educa-Psy →",
    footer_texte: "Actualités et ressources en éducation et psychologie.",
    footer_site_officiel: "Entreprise Educa-Psy ↗",
    footer_confidentialite: "Politique de confidentialité",
    footer_droits: "Tous droits réservés.",
    page_precedente: "Page précédente",
    page_suivante: "Page suivante",
    pagination_articles: "Pagination des articles",
    image_precedente: "Image précédente",
    image_suivante: "Image suivante",
    article_introuvable_titre: "Article introuvable",
    article_introuvable_texte: "L'article que vous cherchez n'existe pas ou a été déplacé.",
    retour_accueil: "← Retour à l'accueil",
    erreur_chargement_articles: "Impossible de charger les articles pour le moment. Vérifiez la configuration de votre base de données.",
    aucun_article: "Aucun article publié pour le moment.",
    aucun_autre_article: "Aucun autre article pour le moment.",
    aucun_article_filtre: "Aucun article ne correspond pour l'instant — essayez une autre recherche ou une autre rubrique.",
    aucune_rubrique: "Aucun contenu dans « Rubriques » pour le moment.",
    rubriques_indisponibles: "Contenu « Rubriques » temporairement indisponible.",
    erreur_chargement_rubriques: "Impossible de charger les fiches « Rubriques » pour le moment.",
    aucune_rubrique_filtre: "Aucun contenu trouvé pour cette sélection.",
    rubrique_introuvable_titre: "Contenu introuvable",
    rubrique_introuvable_texte: "Aucune fiche « Rubriques » spécifiée.",
    voir_rubriques: "Voir les rubriques",
    retour_rubriques: "Retour aux rubriques",
    fiche_introuvable_titre: "Fiche introuvable",
    fiche_introuvable_texte: "Cette fiche « Rubriques » n'existe pas ou a été supprimée.",
    titre_page_accueil: "Educa-Psy — Éducation et psychologie",
    titre_page_articles: "Tous les articles — Educa-Psy",
    titre_page_emplois: "Rubriques — Educa-Psy",
    titre_page_apropos: "À propos — Educa-Psy",
    titre_page_contact: "Contact — Educa-Psy",
    titre_page_connexion: "Connexion — Educa-Psy",
    titre_page_abonnement: "S'abonner à la newsletter — Educa-Psy",
    titre_page_desabonnement: "Se désabonner — Educa-Psy",
    titre_page_confidentialite: "Politique de confidentialité — Educa-Psy",
    titre_page_404: "Page introuvable (404) — Educa-Psy",
    apropos_titre: "À propos d'Educa-Psy",
    apropos_soustitre: "Un média indépendant consacré à l'actualité de l'éducation, de la psychologie et du bien-être.",
    apropos_mission_titre: "Notre mission",
    apropos_mission_p1: "Educa-Psy diffuse des actualités vérifiées, des éclairages scientifiques et des contenus informatifs autour de l'éducation, de la psychologie et de l'accompagnement psychologique et éducatif.",
    apropos_mission_p2: "Notre objectif : rendre les connaissances issues de la recherche accessibles au plus grand nombre — enseignants, parents, étudiants, professionnels de la santé mentale et curieux.",
    apropos_contenu_titre: "Ce que vous trouverez ici",
    apropos_contenu_li1: "<strong>Actualités</strong> : décryptages de rapports internationaux (OMS, UNESCO, UNICEF) et découvertes récentes.",
    apropos_contenu_li2: "<strong>Articles de fond</strong> : dossiers pédagogiques et analyses psychologiques accessibles à tous.",
    apropos_contenu_li3: "<strong>Rubriques</strong> : annonces, faits insolites et informations « bon à savoir » en éducation, psychologie et santé mentale.",
    apropos_equipe_titre: "Qui anime Educa-Psy ?",
    apropos_equipe_p: "Educa-Psy est animé par <strong>Stanley Mazile</strong> et une équipe de rédacteurs passionnés par la psychologie et les sciences de l'éducation. Pour en savoir plus sur nos services d'accompagnement ou nous contacter, rendez-vous sur le site officiel.",
    apropos_cta_site: "Visiter le site officiel ↗",
    apropos_cta_contact: "Nous contacter",
    apropos_intro: "Educa-Psy est une entreprise sociale haïtienne fondée en 2022 par Stanley MAZILE et Clarens SIRENIS (deux psychologues), avec le soutien de l'Agence Universitaire de la Francophonie, AUF Caraïbes, dans le cadre du programme RéSACE, Réseau Solidaire à la Création d'Entreprise. Elle rend accessible des services psychologiques et éducatifs de qualité aux enfants, jeunes et femmes vulnérables, à travers des partenariats solides et un accompagnement personnalisé, dans les départements du Sud, de l'Ouest et de l'Artibonite.",
    apropos_label_fondee: "Fondée en",
    apropos_label_basee: "Basée à",
    apropos_label_deps: "Départements couverts",
    apropos_domaines_titre: "Domaines d'action",
    apropos_chip_1: "Soutien psychologique",
    apropos_chip_2: "Éducation inclusive",
    apropos_chip_3: "Empowerment & mentorat",
    apropos_chip_4: "Arts & médias",
    apropos_chip_5: "Protection de l'enfance",
    apropos_chip_6: "Développement communautaire",
    apropos_cta_titre: "Découvrir notre mission complète",
    apropos_cta_desc: "Pour en savoir plus sur la mission, la vision, les projets et l'équipe d'Educa-Psy, découvrez le portail de l'entreprise.",
    apropos_note: "Ce site est l'espace éditorial d'Educa-Psy, consacré à l'actualité et aux ressources en éducation, psychologie, bien-être et santé mentale, émotions et soutien psychosocial, ainsi qu'à des rubriques « Annonces », « Insolite » et « Bon à savoir » — distinct du site institutionnel de l'organisation.",
    contact_titre: "Contact",
    contact_soustitre: "Une question, une proposition de collaboration ? Écrivez-nous.",
    contact_nom: "Nom",
    contact_nom_ph: "Votre nom",
    contact_email: "Adresse e-mail",
    contact_email_ph: "vous@exemple.com",
    contact_sujet: "Sujet",
    contact_sujet_ph: "Objet de votre message",
    contact_message: "Message",
    contact_msg_ph: "Écrivez votre message ici…",
    contact_envoyer: "Envoyer le message",
    contact_envoi_cours: "Envoi en cours…",
    contact_succes: "Merci ! Votre message a bien été envoyé.",
    contact_erreur: "Une erreur est survenue. Réessayez dans un instant.",
    contact_note: "Votre message est transmis directement à l'équipe Educa-Psy.",
    contact_tel_titre: "📞 Téléphone",
    contact_email_titre: "✉️ E-mail",
    contact_adresse_titre: "📍 Adresse",
    contact_reseaux_titre: "🌐 Réseaux officiels",
    contact_maps_btn: "Ouvrir dans Google Maps →",
    contact_autres_titre: "Autres moyens de nous joindre",
    contact_site_officiel: "Site officiel :",
    contact_reseaux_label: "Réseaux :",
    auth_connexion: "Connexion",
    auth_soustitre: "Accédez à votre espace membre ou créez un compte gratuitement.",
    auth_google_btn: "Continuer avec Google",
    auth_ou: "ou",
    auth_inscription: "Inscription",
    auth_email: "Adresse e-mail",
    auth_mdp: "Mot de passe",
    auth_mdp_ph: "••••••••",
    auth_bouton_connexion: "Se connecter",
    auth_bouton_inscription: "Créer un compte",
    auth_mdp_oublie: "Mot de passe oublié ?",
    auth_email_requis_reset: "Indiquez d'abord votre adresse e-mail ci-dessus.",
    auth_reset_envoye: "E-mail de réinitialisation envoyé — vérifiez votre boîte de réception.",
    auth_deconnexion: "Se déconnecter",
    auth_connecte_comme: "Connecté(e) en tant que",
    auth_lien: "Connexion",
    auth_err_invalid_email: "Adresse e-mail invalide.",
    auth_err_user_not_found: "Aucun compte ne correspond à cet e-mail.",
    auth_err_wrong_password: "Mot de passe incorrect.",
    auth_err_invalid_credential: "E-mail ou mot de passe incorrect.",
    auth_err_email_in_use: "Un compte existe déjà avec cet e-mail.",
    auth_err_weak_password: "Le mot de passe doit contenir au moins 6 caractères.",
    auth_err_too_many: "Trop de tentatives. Réessayez dans quelques minutes.",
    auth_err_popup_blocked: "La fenêtre pop-up a été bloquée par votre navigateur. Veuillez autoriser les pop-ups pour ce site.",
    auth_err_popup_closed: "Connexion annulée avant la fin.",
    auth_err_unauthorized: "Ce domaine n'est pas autorisé dans Firebase Console.",
    auth_err_defaut: "Une erreur est survenue. Réessayez.",
    newsletter_titre: "Abonnez-vous à notre newsletter",
    newsletter_texte: "Recevez nos derniers articles et rubriques par e-mail.",
    newsletter_placeholder: "Votre adresse e-mail",
    newsletter_bouton: "S'abonner",
    newsletter_succes: "Merci de votre inscription !",
    abo_titre: "📬 Newsletter Educa-Psy",
    abo_soustitre: "Recevez chaque semaine nos derniers articles et ressources en éducation, psychologie, bien-être et santé mentale, et émotions.",
    abo_email_ph: "exemple@email.com",
    abo_bouton_gratuit: "S'abonner gratuitement",
    abo_envoi_cours: "En cours…",
    abo_succes_titre: "Bienvenue dans la newsletter Educa-Psy !",
    abo_succes_desc: "Un email de confirmation a été envoyé à",
    abo_erreur: "Une erreur est survenue. Vérifiez votre email et réessayez.",
    abo_note_html: "Gratuit · Sans spam · <a href=\"desabonnement.html\">Se désabonner</a> à tout moment",
    abo_decouvrir_articles: "Découvrir les articles →",
    champs_obligatoires: "Merci de remplir tous les champs obligatoires.",
    desabo_titre: "Se désabonner",
    desabo_texte: "Indiquez l'adresse e-mail à retirer de notre liste de diffusion.",
    desabo_bouton: "Se désabonner",
    desabo_succes: "Vous avez été désabonné(e) avec succès.",
    desabo_erreur: "Adresse introuvable dans notre liste d'abonnés.",
    desabo_retour_accueil: "← Retour à l'accueil",
    desabo_reabonner_texte: "Vous pouvez vous réabonner à tout moment —",
    desabo_reabonner_lien: "cliquez ici",
    lien_desabonnement: "Se désabonner de la newsletter",
    breadcrumb_label: "Fil d'Ariane",
    conf_titre: "Politique de confidentialité",
    conf_maj: "Dernière mise à jour : septembre 2026",
    conf_maj_date: "Dernière mise à jour : 13 août 2026",
    conf_intro_real: "Educa-Psy respecte votre vie privée. Cette page explique quelles données sont collectées sur ce site, pourquoi, et comment vous pouvez les gérer.",
    conf_collecte_titre: "Données que nous collectons",
    conf_collecte_contact: "<strong>Formulaire de contact</strong> — nom, adresse e-mail, sujet et message, uniquement lorsque vous nous écrivez volontairement.",
    conf_collecte_nl: "<strong>Newsletter</strong> — votre adresse e-mail, uniquement si vous vous abonnez.",
    conf_collecte_compte: "<strong>Compte utilisateur</strong> — adresse e-mail et mot de passe (stocké de façon sécurisée et chiffrée par Firebase Authentication ; nous n'y avons jamais accès en clair), uniquement si vous créez un compte.",
    conf_collecte_prefs: "<strong>Préférences locales</strong> — votre choix de thème (clair/sombre) et de langue sont mémorisés dans votre navigateur (stockage local), pas transmis à nos serveurs.",
    conf_usage_titre: "Comment ces données sont utilisées",
    conf_usage_p: "Exclusivement pour répondre à vos messages, vous envoyer la newsletter si vous y êtes abonné(e), et gérer votre compte si vous en créez un. Nous ne vendons ni ne partageons vos données avec des tiers à des fins commerciales.",
    conf_heberg_titre: "Hébergement",
    conf_heberg_p: "Les données sont hébergées via Firebase (Google). Leur traitement est donc soumis aux garanties de sécurité de Google, en plus des règles d'accès propres à Educa-Psy qui limitent la lecture de vos données à l'équipe autorisée.",
    conf_droits_titre: "Vos droits",
    conf_droits_p: "Vous pouvez demander à consulter, corriger ou supprimer vos données (message envoyé, abonnement newsletter, compte utilisateur) à tout moment en nous écrivant via la page <a href=\"contact.html\">Contact</a>.",
    conf_contact_titre: "Nous contacter",
    conf_contact_p: "Pour toute question sur cette politique, utilisez notre <a href=\"contact.html\">formulaire de contact</a>.",
    conf_h1: "1. Qui sommes-nous ?",
    conf_p1: "Educa-Psy (https://educa-psy.web.app) est une publication en ligne dédiée à l'éducation, à la psychologie et à la santé mentale.",
    conf_h2: "2. Données collectées",
    conf_p2_intro: "Nous ne collectons que les données strictement nécessaires aux fonctionnalités que vous utilisez volontairement :",
    conf_p2_li1: "<strong>Newsletter :</strong> votre adresse e-mail est enregistrée dans notre base Firebase Firestore et transmise à Brevo uniquement pour vous envoyer nos actualités et ressources. Vous pouvez vous désabonner à tout moment depuis la page <a href=\"desabonnement.html\">Se désabonner</a>.",
    conf_p2_li2: "<strong>Formulaire de contact :</strong> votre nom, adresse e-mail, sujet et message sont conservés afin de vous répondre.",
    conf_p2_li3: "<strong>Authentification :</strong> si vous créez un compte ou vous connectez via Google (Firebase Authentication), votre adresse e-mail est utilisée pour gérer votre session.",
    conf_h3: "3. Stockage local et cookies",
    conf_p3: "Le site utilise uniquement le stockage local du navigateur (<code>localStorage</code>) pour mémoriser votre préférence de thème (clair ou sombre) et de langue (français, anglais, créole haïtien, espagnol). Nous n'utilisons aucun traceur publicitaire.",
    conf_h4: "4. Partage avec des tiers",
    conf_p4: "Vos données ne sont ni vendues ni cédées. Elles transitent uniquement par nos sous-traitants techniques (Google Firebase pour l'hébergement et la base de données, EmailJS et Brevo pour l'envoi d'e-mails).",
    conf_h5: "5. Vos droits",
    conf_p5: "Conformément aux réglementations en vigueur, vous pouvez demander l'accès, la rectification ou la suppression de vos données personnelles à tout moment via notre <a href=\"contact.html\">page de contact</a>.",
    page_404_titre: "404 — Page introuvable",
    page_404_desc: "La page ou la ressource que vous recherchez n'existe pas, a été renommée ou est temporairement inaccessible.",
    page_404_recherche_placeholder: "Rechercher un article, un thème...",
    page_404_retour_accueil: "← Retour à l'accueil",
    page_404_explorer_articles: "Explorer les articles",
    page_404_rubriques: "Rubriques recommandées :",
    page_404_lien_scroll: "10 règles pour arrêter le scroll et devenir plus productif",
    page_404_lien_chine: "L'intelligence artificielle s'apprend dès l'âge de 6 ans en Chine",
    page_404_lien_rubriques: "Explorer les Rubriques",
    btn_auto_trad: "Traduction auto (EN · HT · ES)",
    nav_auteur: "Stanley Mazile",
    titre_page_stanley: "Stanley Mazile — Psychologue, auteur et co-fondateur d'Educa-Psy",
    auteur_kicker: "Psychologue · Co-fondateur & auteur principal d'Educa-Psy",
    auteur_bio_p1: "Psychologue haïtien et co-fondateur d'Educa-Psy en 2022 aux côtés de Clarens Sirenis, Stanley Mazile consacre son travail à l'accessibilité des connaissances en psychologie, éducation inclusive et soutien psychosocial auprès des jeunes, des familles et des communautés.",
    auteur_bio_p2: "Basé à Grand-Goâve et actif entre les départements du Sud, de l'Ouest et de l'Artibonite, il signe sur Educa-Psy des analyses rigoureuses appuyées sur les publications scientifiques et les données d'institutions de référence (OMS, UNESCO, UNICEF, Banque mondiale), afin d'éclairer les grands enjeux contemporains de santé mentale et d'apprentissage.",
    auteur_btn_articles: "Lire ses articles ↓",
    auteur_btn_contact: "Contacter Stanley Mazile →",
    auteur_fact_1_lbl: "Co-fondateur d'Educa-Psy (avec Clarens Sirenis)",
    auteur_fact_2_lbl: "Programme RéSACE (entrepreneuriat social)",
    auteur_fact_3_lbl: "Intervention dans le Sud, l'Ouest et l'Artibonite",
    auteur_fact_4_lbl: "Articles sourcés et analyses publiés",
    auteur_axes_titre: "Axes de rédaction et d'engagement",
    auteur_axe1_titre: "01. Psychologie & santé mentale",
    auteur_axe1_desc: "Décryptage de la détresse psychologique, prévention du suicide, impact des crises sociales en Haïti et accessibilité des soins psychosociaux.",
    auteur_axe2_titre: "02. Éducation & monde numérique",
    auteur_axe2_desc: "Analyse des usages d'écrans, des algorithmes de vidéos courtes, de l'attention des apprenants et de l'intégration de l'intelligence artificielle à l'école.",
    auteur_axe3_titre: "03. Vulgarisation scientifique",
    auteur_axe3_desc: "Synthèse rigoureuse d'études évaluées par les pairs et de rapports internationaux pour offrir des repères concrets aux lecteurs et aux éducateurs.",
    auteur_articles_titre: "Publications de Stanley Mazile",
    auteur_articles_soustitre: "Retrouvez l'ensemble de ses articles et dossiers récents classés par thématique.",
    auteur_cta_titre: "Collaborer ou solliciter un accompagnement",
    auteur_cta_desc: "Pour une invitation, un partenariat éducatif, une demande d'intervention ou un accompagnement psychosocial avec l'équipe d'Educa-Psy.",
    auteur_cta_apropos: "À propos d'Educa-Psy"
  },
  en: {
    tagline: "Education · Psychology",
    theme_clair: "Light",
    theme_sombre: "Dark",
    skip_to_content: "Skip to main content",
    menu_toggle_aria: "Open menu",
    search_aria: "Search",
    newsletter_aria: "Newsletter",
    lang_select_aria: "Choose language",
    theme_toggle_aria: "Toggle theme",
    nav_accueil: "Home",
    nav_actualites: "News",
    site_information: "Information site",
    nav_newsletter: "Newsletter",
    nav_articles: "Articles",
    nav_education: "Education",
    nav_psychologie: "Psychology",
    nav_bon_a_savoir: "Sections",
    nav_admin: "Admin",
    type_annonces: "Announcements",
    type_insolite: "Unusual",
    type_savoir: "Good to know",
    nav_apropos: "About",
    nav_contact: "Contact",
    a_la_une: "Featured",
    tous: "All",
    articles_recents_titre: "Recent articles",
    voir_tous_articles_fleche: "View all articles →",
    tous_articles_titre: "All articles",
    recherche_articles_placeholder: "Search articles…",
    recherche_articles_aria: "Search articles",
    bon_a_savoir_titre: "Sections",
    rubriques_soustitre: "Announcements, unusual facts, and good-to-know guides on education, psychology, and mental health.",
    recherche_rubriques_placeholder: "Search sections…",
    recherche_rubriques_aria: "Search sections",
    voir_bon_a_savoir: "View all →",
    voir_plus: "See more →",
    lire_bon_a_savoir: "Read guide →",
    lire_la_suite: "Read more →",
    lire_article: "Read article →",
    temps_lecture_suffixe: "min read",
    auteur_role_pub: "Educa-Psy · Publishing",
    auteur_equipe: "Educa-Psy Team",
    rubriques_prefix: "Sections · ",
    rubriques_similaires: "More to explore in Sections",
    partager_article: "Share this article:",
    partager_fiche: "Share this guide:",
    copier_lien: "Copy link",
    copier_court: "Copy",
    lien_copie: "✓ Copied!",
    lien_pret: "Link ready",
    en_savoir_plus: "Learn more ↗",
    telecharger_pdf: "Download PDF",
    sources_liens_utiles: "Sources and useful links",
    sources_references: "Sources and references",
    source_documentaire: "Documentary source",
    source_scientifique: "Scientific source",
    articles_similaires: "Related articles",
    voir_tous_articles: "View all articles",
    cta_titre: "Need support?",
    cta_description: "Educa-Psy supports you with specialized services tailored to your needs:",
    cta_service_psychologie: "Psychology",
    cta_service_education: "Education",
    cta_service_accompagnement: "Guidance & Support",
    cta_bouton_contact: "Contact Educa-Psy →",
    footer_texte: "News and resources on education and psychology.",
    footer_site_officiel: "Educa-Psy Company ↗",
    footer_confidentialite: "Privacy Policy",
    footer_droits: "All rights reserved.",
    page_precedente: "Previous page",
    page_suivante: "Next page",
    pagination_articles: "Article pagination",
    image_precedente: "Previous image",
    image_suivante: "Next image",
    article_introuvable_titre: "Article not found",
    article_introuvable_texte: "The article you are looking for does not exist or has been moved.",
    retour_accueil: "← Back to home",
    erreur_chargement_articles: "Unable to load articles right now. Please check your connection.",
    aucun_article: "No articles published yet.",
    aucun_autre_article: "No other articles yet.",
    aucun_article_filtre: "No articles match yet — try another search or category.",
    aucune_rubrique: "No content in Sections yet.",
    rubriques_indisponibles: "Sections content is temporarily unavailable.",
    erreur_chargement_rubriques: "Unable to load Sections guides right now.",
    aucune_rubrique_filtre: "No content found for this selection.",
    rubrique_introuvable_titre: "Content not found",
    rubrique_introuvable_texte: "No guide specified.",
    voir_rubriques: "View sections",
    retour_rubriques: "Back to sections",
    fiche_introuvable_titre: "Guide not found",
    fiche_introuvable_texte: "This guide does not exist or has been removed.",
    titre_page_accueil: "Educa-Psy — Education and Psychology",
    titre_page_articles: "All Articles — Educa-Psy",
    titre_page_emplois: "Sections — Educa-Psy",
    titre_page_apropos: "About — Educa-Psy",
    titre_page_contact: "Contact — Educa-Psy",
    titre_page_connexion: "Log in — Educa-Psy",
    titre_page_abonnement: "Subscribe to the newsletter — Educa-Psy",
    titre_page_desabonnement: "Unsubscribe — Educa-Psy",
    titre_page_confidentialite: "Privacy Policy — Educa-Psy",
    titre_page_404: "Page not found (404) — Educa-Psy",
    apropos_titre: "About Educa-Psy",
    apropos_soustitre: "An independent media outlet dedicated to education, psychology, and well-being news.",
    apropos_mission_titre: "Our mission",
    apropos_mission_p1: "Educa-Psy shares verified news, scientific insights, and informative resources on education, psychology, and educational and psychological support.",
    apropos_mission_p2: "Our goal is to make research-based knowledge accessible to everyone — teachers, parents, students, mental health professionals, and curious readers.",
    apropos_contenu_titre: "What you will find here",
    apropos_contenu_li1: "<strong>News</strong>: breakdowns of international reports (WHO, UNESCO, UNICEF) and recent research.",
    apropos_contenu_li2: "<strong>In-depth articles</strong>: educational features and accessible psychological analyses.",
    apropos_contenu_li3: "<strong>Sections</strong>: announcements, unusual facts, and good-to-know information in education, psychology, and mental health.",
    apropos_equipe_titre: "Who runs Educa-Psy?",
    apropos_equipe_p: "Educa-Psy is led by <strong>Stanley Mazile</strong> and a team of writers passionate about psychology and education sciences. Visit the official website to learn more about our support services or get in touch.",
    apropos_cta_site: "Visit official website ↗",
    apropos_cta_contact: "Contact us",
    apropos_intro: "Educa-Psy is a Haitian social enterprise founded in 2022 by Stanley MAZILE and Clarens SIRENIS (two psychologists), with the support of the Agence Universitaire de la Francophonie (AUF Caraïbes) through the RéSACE program. It provides accessible, high-quality psychological and educational services to vulnerable children, youth, and women through strong partnerships and personalized support across the South, West, and Artibonite departments.",
    apropos_label_fondee: "Founded in",
    apropos_label_basee: "Based in",
    apropos_label_deps: "Departments covered",
    apropos_domaines_titre: "Areas of action",
    apropos_chip_1: "Psychological support",
    apropos_chip_2: "Inclusive education",
    apropos_chip_3: "Empowerment & mentoring",
    apropos_chip_4: "Arts & media",
    apropos_chip_5: "Child protection",
    apropos_chip_6: "Community development",
    apropos_cta_titre: "Discover our full mission",
    apropos_cta_desc: "To learn more about Educa-Psy's mission, vision, projects, and team, visit our official portal.",
    apropos_note: "This website is Educa-Psy's editorial space dedicated to news and resources on education, psychology, well-being and mental health, emotions, and psychosocial support, as well as the Announcements, Unusual, and Good to Know sections — separate from the organization's institutional site.",
    contact_titre: "Contact",
    contact_soustitre: "A question, a collaboration idea? Write to us.",
    contact_nom: "Name",
    contact_nom_ph: "Your name",
    contact_email: "Email address",
    contact_email_ph: "you@example.com",
    contact_sujet: "Subject",
    contact_sujet_ph: "Subject of your message",
    contact_message: "Message",
    contact_msg_ph: "Write your message here…",
    contact_envoyer: "Send message",
    contact_envoi_cours: "Sending…",
    contact_succes: "Thank you! Your message has been sent.",
    contact_erreur: "Something went wrong. Please try again shortly.",
    contact_note: "Your message is sent directly to the Educa-Psy team.",
    contact_tel_titre: "📞 Phone",
    contact_email_titre: "✉️ Email",
    contact_adresse_titre: "📍 Address",
    contact_reseaux_titre: "🌐 Official channels",
    contact_maps_btn: "Open in Google Maps →",
    contact_autres_titre: "Other ways to reach us",
    contact_site_officiel: "Official site:",
    contact_reseaux_label: "Social:",
    auth_connexion: "Log in",
    auth_soustitre: "Access your member space or create a free account.",
    auth_google_btn: "Continue with Google",
    auth_ou: "or",
    auth_inscription: "Sign up",
    auth_email: "Email address",
    auth_mdp: "Password",
    auth_mdp_ph: "••••••••",
    auth_bouton_connexion: "Log in",
    auth_bouton_inscription: "Create account",
    auth_mdp_oublie: "Forgot password?",
    auth_email_requis_reset: "Enter your email address above first.",
    auth_reset_envoye: "Password reset email sent — please check your inbox.",
    auth_deconnexion: "Log out",
    auth_connecte_comme: "Signed in as",
    auth_lien: "Log in",
    auth_err_invalid_email: "Invalid email address.",
    auth_err_user_not_found: "No account matches this email address.",
    auth_err_wrong_password: "Incorrect password.",
    auth_err_invalid_credential: "Incorrect email or password.",
    auth_err_email_in_use: "An account already exists with this email.",
    auth_err_weak_password: "Password must be at least 6 characters long.",
    auth_err_too_many: "Too many attempts. Please try again in a few minutes.",
    auth_err_popup_blocked: "The pop-up window was blocked by your browser. Please allow pop-ups for this site.",
    auth_err_popup_closed: "Sign-in was canceled before completion.",
    auth_err_unauthorized: "This domain is not authorized in Firebase Console.",
    auth_err_defaut: "Something went wrong. Please try again.",
    newsletter_titre: "Subscribe to our newsletter",
    newsletter_texte: "Get our latest articles and sections by email.",
    newsletter_placeholder: "Your email address",
    newsletter_bouton: "Subscribe",
    newsletter_succes: "Thanks for subscribing!",
    abo_titre: "📬 Educa-Psy Newsletter",
    abo_soustitre: "Receive our latest articles and resources on education, psychology, well-being, mental health, and emotions every week.",
    abo_email_ph: "you@example.com",
    abo_bouton_gratuit: "Subscribe for free",
    abo_envoi_cours: "Sending…",
    abo_succes_titre: "Welcome to the Educa-Psy newsletter!",
    abo_succes_desc: "A confirmation email has been sent to",
    abo_erreur: "An error occurred. Check your email and try again.",
    abo_note_html: "Free · No spam · <a href=\"desabonnement.html?lang=en\">Unsubscribe</a> anytime",
    abo_decouvrir_articles: "Explore articles →",
    champs_obligatoires: "Please fill in all required fields.",
    desabo_titre: "Unsubscribe",
    desabo_texte: "Enter the email address to remove from our mailing list.",
    desabo_bouton: "Unsubscribe",
    desabo_succes: "You have been successfully unsubscribed.",
    desabo_erreur: "This address was not found in our subscribers.",
    desabo_retour_accueil: "← Back to home",
    desabo_reabonner_texte: "You can resubscribe anytime —",
    desabo_reabonner_lien: "click here",
    lien_desabonnement: "Unsubscribe from the newsletter",
    breadcrumb_label: "Breadcrumbs",
    conf_titre: "Privacy Policy",
    conf_maj: "Last updated: September 2026",
    conf_maj_date: "Last updated: August 13, 2026",
    conf_intro_real: "Educa-Psy respects your privacy. This page explains what data is collected on this site, why it is collected, and how you can manage it.",
    conf_collecte_titre: "Data we collect",
    conf_collecte_contact: "<strong>Contact form</strong> — name, email address, subject, and message, only when you voluntarily write to us.",
    conf_collecte_nl: "<strong>Newsletter</strong> — your email address, only if you subscribe.",
    conf_collecte_compte: "<strong>User account</strong> — email address and password (stored securely and encrypted by Firebase Authentication; we never have access to it in plain text), only if you create an account.",
    conf_collecte_prefs: "<strong>Local preferences</strong> — your theme choice (light/dark) and language are saved in your browser (local storage), not sent to our servers.",
    conf_usage_titre: "How this data is used",
    conf_usage_p: "Exclusively to reply to your messages, send you the newsletter if subscribed, and manage your account if you create one. We never sell or share your data with third parties for commercial purposes.",
    conf_heberg_titre: "Hosting",
    conf_heberg_p: "Data is hosted via Firebase (Google). Its processing is therefore subject to Google's security safeguards, in addition to Educa-Psy's own access rules that limit reading your data to authorized team members.",
    conf_droits_titre: "Your rights",
    conf_droits_p: "You can request to view, correct, or delete your data (sent messages, newsletter subscription, user account) at any time by writing to us via the <a href=\"contact.html?lang=en\">Contact</a> page.",
    conf_contact_titre: "Contact us",
    conf_contact_p: "For any questions about this policy, use our <a href=\"contact.html?lang=en\">contact form</a>.",
    conf_h1: "1. Who are we?",
    conf_p1: "Educa-Psy (https://educa-psy.web.app) is an online publication dedicated to education, psychology, and mental health.",
    conf_h2: "2. Data collected",
    conf_p2_intro: "We only collect data strictly necessary for the features you voluntarily use:",
    conf_p2_li1: "<strong>Newsletter:</strong> your email address is stored in Firebase Firestore and sent to Brevo solely to send you our news and resources. You can unsubscribe anytime on the <a href=\"desabonnement.html?lang=en\">Unsubscribe</a> page.",
    conf_p2_li2: "<strong>Contact form:</strong> your name, email address, subject, and message are kept in order to reply to you.",
    conf_p2_li3: "<strong>Authentication:</strong> if you create an account or sign in with Google (Firebase Authentication), your email address is used to manage your session.",
    conf_h3: "3. Local storage and cookies",
    conf_p3: "The site only uses browser local storage (<code>localStorage</code>) to remember your theme preference (light or dark) and language (French, English, Haitian Creole, Spanish). We do not use advertising trackers.",
    conf_h4: "4. Third-party sharing",
    conf_p4: "Your data is never sold or transferred. It only passes through our technical providers (Google Firebase for hosting and database, EmailJS and Brevo for email delivery).",
    conf_h5: "5. Your rights",
    conf_p5: "In accordance with applicable regulations, you may request access, correction, or deletion of your personal data at any time via our <a href=\"contact.html?lang=en\">contact page</a>.",
    page_404_titre: "404 — Page Not Found",
    page_404_desc: "The page or resource you are looking for does not exist, has been moved, or is temporarily unavailable.",
    page_404_recherche_placeholder: "Search for an article, a topic...",
    page_404_retour_accueil: "← Back to Home",
    page_404_explorer_articles: "Browse Articles",
    page_404_rubriques: "Recommended Sections:",
    page_404_lien_scroll: "10 Rules to Stop Scrolling and Become More Productive",
    page_404_lien_chine: "Artificial Intelligence Is Taught From Age 6 in China",
    page_404_lien_rubriques: "Explore Sections",
    btn_auto_trad: "Auto-translate (EN · HT · ES)",
    nav_auteur: "Stanley Mazile",
    titre_page_stanley: "Stanley Mazile — Psychologist, Author & Co-Founder of Educa-Psy",
    auteur_kicker: "Psychologist · Co-Founder & Lead Author at Educa-Psy",
    auteur_bio_p1: "A Haitian psychologist who co-founded Educa-Psy in 2022 alongside Clarens Sirenis, Stanley Mazile is dedicated to making knowledge in psychology, inclusive education, and psychosocial support accessible to youth, families, and communities.",
    auteur_bio_p2: "Based in Grand-Goâve and active across the Sud, Ouest, and Artibonite departments, he writes evidence-based analyses for Educa-Psy grounded in peer-reviewed research and data from leading institutions (WHO, UNESCO, UNICEF, World Bank) to illuminate contemporary mental health and learning challenges.",
    auteur_btn_articles: "Read his articles ↓",
    auteur_btn_contact: "Contact Stanley Mazile →",
    auteur_fact_1_lbl: "Co-founder of Educa-Psy (with Clarens Sirenis)",
    auteur_fact_2_lbl: "RéSACE social entrepreneurship program",
    auteur_fact_3_lbl: "Field reach across Sud, Ouest & Artibonite",
    auteur_fact_4_lbl: "Peer-referenced articles & analyses published",
    auteur_axes_titre: "Editorial Focus & Core Areas",
    auteur_axe1_titre: "01. Psychology & Mental Health",
    auteur_axe1_desc: "Examining psychological distress, suicide prevention, the mental health impact of crises in Haiti, and access to psychosocial care.",
    auteur_axe2_titre: "02. Education & Digital Life",
    auteur_axe2_desc: "Exploring screen habits, short-form video algorithms, student attention, and the responsible integration of artificial intelligence in schools.",
    auteur_axe3_titre: "03. Science Communication",
    auteur_axe3_desc: "Translating peer-reviewed studies and international policy reports into clear, actionable guidance for readers, parents, and educators.",
    auteur_articles_titre: "Articles by Stanley Mazile",
    auteur_articles_soustitre: "Browse all of his published articles and evidence-based analyses by topic.",
    auteur_cta_titre: "Collaborate or Request Support",
    auteur_cta_desc: "Reach out for speaking invitations, educational partnerships, workshops, or psychosocial support with the Educa-Psy team.",
    auteur_cta_apropos: "About Educa-Psy"
  },
  ht: {
    tagline: "Edikasyon · Sikoloji",
    theme_clair: "Klè",
    theme_sombre: "Fonse",
    skip_to_content: "Ale dirèk nan kontni prensipal la",
    menu_toggle_aria: "Ouvri meni an",
    search_aria: "Chèche",
    newsletter_aria: "Bilten",
    lang_select_aria: "Chwazi lang lan",
    theme_toggle_aria: "Chanje tèm nan",
    nav_accueil: "Akèy",
    nav_actualites: "Nouvèl",
    site_information: "Sit enfòmasyon",
    nav_newsletter: "Bilten",
    nav_articles: "Atik",
    nav_education: "Edikasyon",
    nav_psychologie: "Sikoloji",
    nav_bon_a_savoir: "Ribrik",
    nav_admin: "Admin",
    type_annonces: "Anons",
    type_insolite: "Ensolit",
    type_savoir: "Bon pou konnen",
    nav_apropos: "Konsènan nou",
    nav_contact: "Kontak",
    a_la_une: "Nan tèt liy",
    tous: "Tout",
    articles_recents_titre: "Dènye atik yo",
    voir_tous_articles_fleche: "Wè tout atik yo →",
    tous_articles_titre: "Tout atik yo",
    recherche_articles_placeholder: "Chèche yon atik…",
    recherche_articles_aria: "Chèche yon atik",
    bon_a_savoir_titre: "Ribrik",
    rubriques_soustitre: "Anons, fe ensolit ak enfòmasyon « bon pou konnen » nan edikasyon, sikoloji ak sante mantal.",
    recherche_rubriques_placeholder: "Chèche nan Ribrik…",
    recherche_rubriques_aria: "Chèche nan Ribrik",
    voir_bon_a_savoir: "Wè tout →",
    voir_plus: "Wè plis →",
    lire_bon_a_savoir: "Li fich la →",
    lire_la_suite: "Li rès la →",
    lire_article: "Li atik la →",
    temps_lecture_suffixe: "min lekti",
    auteur_role_pub: "Educa-Psy · Piblikasyon",
    auteur_equipe: "Ekip Educa-Psy",
    rubriques_prefix: "Ribrik · ",
    rubriques_similaires: "Pou dekouvri tou nan Ribrik",
    partager_article: "Pataje atik sa a :",
    partager_fiche: "Pataje fich sa a :",
    copier_lien: "Kopye lyen an",
    copier_court: "Kopye",
    lien_copie: "✓ Kopye!",
    lien_pret: "Lyen pare",
    en_savoir_plus: "Aprann plis ↗",
    telecharger_pdf: "Telechaje PDF la",
    sources_liens_utiles: "Sous ak lyen itil",
    sources_references: "Sous ak referans dokimantè",
    source_documentaire: "Sous dokimantè",
    source_scientifique: "Sous syantifik",
    articles_similaires: "Atik ki sanble",
    voir_tous_articles: "Wè tout atik yo",
    cta_titre: "Bezwen akonpayman?",
    cta_description: "Educa-Psy akonpaye w ak sèvis espesyalize ki adapte ak bezwen w yo :",
    cta_service_psychologie: "Sikoloji",
    cta_service_education: "Edikasyon",
    cta_service_accompagnement: "Akonpayman",
    cta_bouton_contact: "Kontakte Educa-Psy →",
    footer_texte: "Nouvèl ak resous nan edikasyon ak sikoloji.",
    footer_site_officiel: "Antrepriz Educa-Psy ↗",
    footer_confidentialite: "Politik konfidansyalite",
    footer_droits: "Tout dwa rezève.",
    page_precedente: "Paj anvan",
    page_suivante: "Paj apre",
    pagination_articles: "Pajinasyon atik yo",
    image_precedente: "Imaj anvan",
    image_suivante: "Imaj apre",
    article_introuvable_titre: "Atik la pa jwenn",
    article_introuvable_texte: "Atik w ap chèche a pa egziste oswa yo deplase l.",
    retour_accueil: "← Retounen nan Akèy",
    erreur_chargement_articles: "Nou pa ka chaje atik yo kounye a. Verifye koneksyon w.",
    aucun_article: "Poko gen atik pibliye pou kounye a.",
    aucun_autre_article: "Poko gen lòt atik pou kounye a.",
    aucun_article_filtre: "Pa gen okenn atik ki koresponn pou kounye a — eseye yon lòt rechèch oswa yon lòt kategori.",
    aucune_rubrique: "Poko gen kontni nan « Ribrik » pou kounye a.",
    rubriques_indisponibles: "Kontni « Ribrik » la pa disponib pou yon ti tan.",
    erreur_chargement_rubriques: "Nou pa ka chaje fich « Ribrik » yo kounye a.",
    aucune_rubrique_filtre: "Pa gen kontni ki jwenn pou chwa sa a.",
    rubrique_introuvable_titre: "Kontni pa jwenn",
    rubrique_introuvable_texte: "Pa gen okenn fich « Ribrik » ki presize.",
    voir_rubriques: "Wè ribrik yo",
    retour_rubriques: "Retounen nan ribrik yo",
    fiche_introuvable_titre: "Fich la pa jwenn",
    fiche_introuvable_texte: "Fich « Ribrik » sa a pa egziste oswa yo efase l.",
    titre_page_accueil: "Educa-Psy — Edikasyon ak sikoloji",
    titre_page_articles: "Tout atik yo — Educa-Psy",
    titre_page_emplois: "Ribrik — Educa-Psy",
    titre_page_apropos: "Konsènan nou — Educa-Psy",
    titre_page_contact: "Kontak — Educa-Psy",
    titre_page_connexion: "Koneksyon — Educa-Psy",
    titre_page_abonnement: "Abòne w nan bilten an — Educa-Psy",
    titre_page_desabonnement: "Dezabòne — Educa-Psy",
    titre_page_confidentialite: "Politik konfidansyalite — Educa-Psy",
    titre_page_404: "Paj la pa jwenn (404) — Educa-Psy",
    apropos_titre: "Konsènan Educa-Psy",
    apropos_soustitre: "Yon medya endepandan ki konsakre ak aktyalite edikasyon, sikoloji ak byennèt.",
    apropos_mission_titre: "Misyon nou",
    apropos_mission_p1: "Educa-Psy pibliye nouvèl verifye, analiz syantifik ak kontni enfòmatif sou edikasyon, sikoloji ak akonpayman sikolojik ak edikatif.",
    apropos_mission_p2: "Objektif nou se mete konesans rechèch yo a la pòte tout moun — pwofesè, paran, etidyan, pwofesyonèl sante mantal ak tout moun ki kirye.",
    apropos_contenu_titre: "Sa w ap jwenn isit la",
    apropos_contenu_li1: "<strong>Aktyalite</strong> : analiz rapò entènasyonal (OMS, UNESCO, UNICEF) ak dènye dekouvèt yo.",
    apropos_contenu_li2: "<strong>Atik apwofondi</strong> : dosye pedagojik ak analiz sikolojik ki klè pou tout moun.",
    apropos_contenu_li3: "<strong>Ribrik</strong> : anons, fe ensolit ak enfòmasyon « bon pou konnen » nan edikasyon, sikoloji ak sante mantal.",
    apropos_equipe_titre: "Kiyès ki anime Educa-Psy ?",
    apropos_equipe_p: "<strong>Stanley Mazile</strong> ansanm ak yon ekip redaktè ki pasyone pou sikoloji ak syans edikasyon ap anime Educa-Psy. Pou konnen plis sou sèvis akonpayman nou yo oswa kontakte nou, vizite sit ofisyèl la.",
    apropos_cta_site: "Vizite sit ofisyèl la ↗",
    apropos_cta_contact: "Kontakte nou",
    apropos_intro: "Educa-Psy se yon antrepriz sosyal ayisyen ki fonde an 2022 pa Stanley MAZILE ak Clarens SIRENIS (de sikològ), avèk sipò Ajans Inivèsitè Frankofoni, AUF Karayib, nan kad pwogram RéSACE. Li bay timoun, jèn ak fanm vilnerab yo aksè ak sèvis sikolojik ak edikatif ki gen kalite atravè patenarya solid ak akonpayman pèsonalize nan depatman Sid, Lwès ak Latibonit.",
    apropos_label_fondee: "Fonde an",
    apropos_label_basee: "Baze nan",
    apropos_label_deps: "Depatman kouvri",
    apropos_domaines_titre: "Domèn aksyon",
    apropos_chip_1: "Sipò sikolojik",
    apropos_chip_2: "Edikasyon enklizif",
    apropos_chip_3: "Otonòmizasyon & mantora",
    apropos_chip_4: "A & medya",
    apropos_chip_5: "Pwoteksyon timoun",
    apropos_chip_6: "Devlopman kominotè",
    apropos_cta_titre: "Dekouvri misyon konplè nou an",
    apropos_cta_desc: "Pou konnen plis sou misyon, vizyon, pwojè ak ekip Educa-Psy la, dekouvri pòtay ofisyèl antrepriz la.",
    apropos_note: "Sit sa a se espas editoryal Educa-Psy, ki konsakre ak aktyalite ak resous nan edikasyon, sikoloji, byennèt ak sante mantal, emosyon ak sipò sikososyal, ansanm ak ribrik « Anons », « Ensolit » ak « Bon pou konnen » — li diferan ak sit enstitisyonèl òganizasyon an.",
    contact_titre: "Kontak",
    contact_soustitre: "Yon kesyon, yon pwopozisyon kolaborasyon? Ekri nou.",
    contact_nom: "Non",
    contact_nom_ph: "Non ou",
    contact_email: "Imèl",
    contact_email_ph: "ou@egzanp.com",
    contact_sujet: "Sijè",
    contact_sujet_ph: "Sijè mesaj ou a",
    contact_message: "Mesaj",
    contact_msg_ph: "Ekri mesaj ou a isit la…",
    contact_envoyer: "Voye mesaj la",
    contact_envoi_cours: "L ap voye…",
    contact_succes: "Mèsi! Mesaj ou a voye.",
    contact_erreur: "Gen yon pwoblèm. Eseye ankò talè.",
    contact_note: "Mesaj ou a transmèt dirèkteman bay ekip Educa-Psy la.",
    contact_tel_titre: "📞 Telefòn",
    contact_email_titre: "✉️ Imèl",
    contact_adresse_titre: "📍 Adrès",
    contact_reseaux_titre: "🌐 Rezo ofisyèl yo",
    contact_maps_btn: "Ouvri nan Google Maps →",
    contact_autres_titre: "Lòt fason pou kontakte nou",
    contact_site_officiel: "Sit ofisyèl :",
    contact_reseaux_label: "Rezo :",
    auth_connexion: "Konekte",
    auth_soustitre: "Aksede nan espas manm ou oswa kreye yon kont gratis.",
    auth_google_btn: "Kontinye ak Google",
    auth_ou: "oswa",
    auth_inscription: "Enskri",
    auth_email: "Imèl",
    auth_mdp: "Modpas",
    auth_mdp_ph: "••••••••",
    auth_bouton_connexion: "Konekte",
    auth_bouton_inscription: "Kreye kont",
    auth_mdp_oublie: "Ou bliye modpas ou?",
    auth_email_requis_reset: "Antre imèl ou anwo a anvan.",
    auth_reset_envoye: "Nou voye imèl reyinisyalizasyon an — verifye bwat resepsyon w.",
    auth_deconnexion: "Dekonekte",
    auth_connecte_comme: "Ou konekte kòm",
    auth_lien: "Konekte",
    auth_err_invalid_email: "Adrès imèl la pa bon.",
    auth_err_user_not_found: "Pa gen kont ki matche ak imèl sa a.",
    auth_err_wrong_password: "Modpas la pa kòrèk.",
    auth_err_invalid_credential: "Imèl oswa modpas la pa kòrèk.",
    auth_err_email_in_use: "Gen yon kont deja ak imèl sa a.",
    auth_err_weak_password: "Modpas la dwe gen omwen 6 karaktè.",
    auth_err_too_many: "Twòp esè. Eseye ankò nan kèk minit.",
    auth_err_popup_blocked: "Navigatè w la bloke fenèt pop-up la. Tanpri otorize pop-up pou sit sa a.",
    auth_err_popup_closed: "Koneksyon an te kanpe anvan l fini.",
    auth_err_unauthorized: "Domèn sa a pa otorize nan Firebase Console.",
    auth_err_defaut: "Gen yon erè ki fèt. Eseye ankò.",
    newsletter_titre: "Abòne w nan bilten nou an",
    newsletter_texte: "Resevwa dènye atik ak ribrik nou yo pa imèl.",
    newsletter_placeholder: "Imèl ou",
    newsletter_bouton: "Abòne",
    newsletter_succes: "Mèsi paske ou abòne!",
    abo_titre: "📬 Bilten Educa-Psy",
    abo_soustitre: "Resevwa chak semèn dènye atik ak resous nou yo nan edikasyon, sikoloji, byennèt ak sante mantal, ak emosyon.",
    abo_email_ph: "egzanp@imel.com",
    abo_bouton_gratuit: "Abòne gratis",
    abo_envoi_cours: "Ap anrejistre…",
    abo_succes_titre: "Byenveni nan bilten Educa-Psy!",
    abo_succes_desc: "Nou voye yon imèl konfimasyon bay",
    abo_erreur: "Gen yon erè. Verifye imèl ou epi eseye ankò.",
    abo_note_html: "Gratis · San spam · <a href=\"desabonnement.html?lang=ht\">Dezabòne</a> nenpòt ki lè",
    abo_decouvrir_articles: "Dekouvri atik yo →",
    champs_obligatoires: "Tanpri ranpli tout chan obligatwa yo.",
    desabo_titre: "Dezabòne",
    desabo_texte: "Antre imèl ou vle retire nan lis nou an.",
    desabo_bouton: "Dezabòne",
    desabo_succes: "Ou dezabòne avèk siksè.",
    desabo_erreur: "Nou pa jwenn imèl sa a nan abòne nou yo.",
    desabo_retour_accueil: "← Retounen nan Akèy",
    desabo_reabonner_texte: "Ou ka reabòne nenpòt ki lè —",
    desabo_reabonner_lien: "klike isit la",
    lien_desabonnement: "Dezabòne nan bilten an",
    breadcrumb_label: "Fil Ariàn",
    conf_titre: "Politik Konfidansyalite",
    conf_maj: "Dènye mizajou : septanm 2026",
    conf_maj_date: "Dènye mizajou : 13 out 2026",
    conf_intro_real: "Educa-Psy respekte vi prive w. Paj sa a eksplike ki done nou kolekte sou sit sa a, poukisa, ak kijan ou ka jere yo.",
    conf_collecte_titre: "Done nou kolekte",
    conf_collecte_contact: "<strong>Fòmilè kontak</strong> — non w, imèl ou, sijè ak mesaj ou, sèlman lè ou ekri nou volontèman.",
    conf_collecte_nl: "<strong>Bilten</strong> — imèl ou, sèlman si ou abòne.",
    conf_collecte_compte: "<strong>Kont itilizatè</strong> — imèl ak modpas (ki estoke ak chifre an sekirite pa Firebase Authentication ; nou pa janm gen aksè ak li an klè), sèlman si ou kreye yon kont.",
    conf_collecte_prefs: "<strong>Preferans lokal</strong> — chwa tèm ou (klè/fonse) ak lang ou sove nan navigatè w la (estokaj lokal), yo pa voye yo bay sèvè nou yo.",
    conf_usage_titre: "Kijan done sa yo itilize",
    conf_usage_p: "Sèlman pou reponn mesaj ou yo, voye bilten an ba ou si w abòne, epi jere kont ou si w kreye youn. Nou pa janm vann ni pataje done w yo ak lòt moun pou rezon komèsyal.",
    conf_heberg_titre: "Ebèjman",
    conf_heberg_p: "Done yo ebèje sou Firebase (Google). Tretman yo soumèt anba garanti sekirite Google yo, anplis règ aksè pa Educa-Psy ki limite lekti done w yo bay ekip otorize a sèlman.",
    conf_droits_titre: "Dwa ou yo",
    conf_droits_p: "Ou ka mande pou wè, korije oswa efase done w yo (mesaj voye, abònman bilten, kont itilizatè) nenpòt ki lè lè w ekri nou via paj <a href=\"contact.html?lang=ht\">Kontak</a> la.",
    conf_contact_titre: "Kontakte nou",
    conf_contact_p: "Pou nenpòt kesyon sou politik sa a, itilize <a href=\"contact.html?lang=ht\">fòmilè kontak nou an</a>.",
    conf_h1: "1. Kiyès nou ye?",
    conf_p1: "Educa-Psy (https://educa-psy.web.app) se yon piblikasyon sou entènèt ki konsakre nan edikasyon, sikoloji ak sante mantal.",
    conf_h2: "2. Done nou kolekte",
    conf_p2_intro: "Nou kolekte sèlman done ki nesesè nèt pou fonksyonalite ou chwazi itilize yo :",
    conf_p2_li1: "<strong>Bilten :</strong> imèl ou anrejistre nan baz Firebase Firestore nou an epi voye bay Brevo sèlman pou voye nouvèl ak resous nou yo. Ou ka dezabòne nenpòt ki lè sou paj <a href=\"desabonnement.html?lang=ht\">Dezabòne</a> a.",
    conf_p2_li2: "<strong>Fòmilè kontak :</strong> non w, imèl ou, sijè ak mesaj ou yo konsève pou nou ka reponn ou.",
    conf_p2_li3: "<strong>Otantifikasyon :</strong> si w kreye yon kont oswa konekte ak Google (Firebase Authentication), imèl ou sèvi pou jere sesyon w.",
    conf_h3: "3. Estokaj lokal ak koukiz",
    conf_p3: "Sit la itilize sèlman estokaj lokal navigatè a (<code>localStorage</code>) pou sonje tèm ou chwazi a (klè oswa fonse) ak lang lan (fransè, anglè, kreyòl ayisyen, panyòl). Nou pa itilize okenn traker piblisite.",
    conf_h4: "4. Pataj ak twazyèm pati",
    conf_p4: "Done w yo pa janm vann ni bay lòt moun. Yo pase sèlman pa patnè teknik nou yo (Google Firebase pou ebèjman ak baz done, EmailJS ak Brevo pou voye imèl).",
    conf_h5: "5. Dwa w yo",
    conf_p5: "Dapre règleman yo, ou ka mande aksè, koreksyon oswa sipresyon done pèsonèl ou nenpòt ki lè atravè <a href=\"contact.html?lang=ht\">paj kontak nou an</a>.",
    page_404_titre: "404 — Paj la pa jwenn",
    page_404_desc: "Paj oswa resous w ap chèche a pa egziste, yo chanje non l oswa li pa disponib pou kounye a.",
    page_404_recherche_placeholder: "Chèche yon atik, yon sijè...",
    page_404_retour_accueil: "← Retounen nan Akèy",
    page_404_explorer_articles: "Eksplore Atik yo",
    page_404_rubriques: "Seksyon Rekòmande yo:",
    page_404_lien_scroll: "10 règ pou sispann defile epi vin pi pwodiktif",
    page_404_lien_chine: "Entèlijans atifisyèl ap anseye depi laj 6 an nan peyi Lachin",
    page_404_lien_rubriques: "Eksplore Ribrik yo",
    btn_auto_trad: "Tradiksyon otomatik (EN · HT · ES)",
    nav_auteur: "Stanley Mazile",
    titre_page_stanley: "Stanley Mazile — Sikològ, otè ak ko-fondatè Educa-Psy",
    auteur_kicker: "Sikològ · Ko-fondatè ak otè prensipal Educa-Psy",
    auteur_bio_p1: "Sikològ ayisyen ki ko-fonde Educa-Psy an 2022 ansanm ak Clarens Sirenis, Stanley Mazile konsakre travay li pou rann konesans nan sikoloji, edikasyon enklizif ak sipò sikososyal aksesib pou jèn yo, fanmi yo ak kominote yo.",
    auteur_bio_p2: "Li baze nan Gran Gwav epi l ap travay nan depatman Sid, Lwès ak Latibonit. Sou Educa-Psy, li pibliye analiz ki chita sou rechèch syantifik ak done gwo enstitisyon yo (OMS, UNESCO, UNICEF, Bank Mondyal) pou klere gwo defi sante mantal ak aprantisaj jodi a.",
    auteur_btn_articles: "Li atik li yo ↓",
    auteur_btn_contact: "Kontakte Stanley Mazile →",
    auteur_fact_1_lbl: "Ko-fondatè Educa-Psy (ak Clarens Sirenis)",
    auteur_fact_2_lbl: "Pwogram RéSACE (antreprenarya sosyal)",
    auteur_fact_3_lbl: "Entèvansyon nan Sid, Lwès ak Latibonit",
    auteur_fact_4_lbl: "Atik ak analiz syantifik pibliye",
    auteur_axes_titre: "Domèn redaksyon ak angajman",
    auteur_axe1_titre: "01. Sikoloji ak sante mantal",
    auteur_axe1_desc: "Analiz sou detrès sikolojik, prevansyon swisid, enpak kriz sosyal yo ann Ayiti ak aksè nan swen sikososyal.",
    auteur_axe2_titre: "02. Edikasyon ak mond dijital",
    auteur_axe2_desc: "Etid sou itilizasyon ekran, algoritm videyo kout, konsantrasyon elèv yo ak aprantisaj entèlijans atifisyèl nan lekòl yo.",
    auteur_axe3_titre: "03. Vilgarizasyon syantifik",
    auteur_axe3_desc: "Rezime klè etid syantifik ak rapò entènasyonal pou bay lektè yo, paran yo ak edikatè yo bon jan repè.",
    auteur_articles_titre: "Piblikasyon Stanley Mazile yo",
    auteur_articles_soustitre: "Dekouvri tout atik ak dosye li pibliye yo pa kategori.",
    auteur_cta_titre: "Kolabore oswa mande akonpayman",
    auteur_cta_desc: "Pou yon envitasyon, yon patenarya edikatif, yon konferans oswa yon sipò sikososyal ak ekip Educa-Psy.",
    auteur_cta_apropos: "Konsènan Educa-Psy"
  },
  es: {
    tagline: "Educación · Psicología",
    theme_clair: "Claro",
    theme_sombre: "Oscuro",
    skip_to_content: "Ir al contenido principal",
    menu_toggle_aria: "Abrir menú",
    search_aria: "Buscar",
    newsletter_aria: "Boletín",
    lang_select_aria: "Elegir idioma",
    theme_toggle_aria: "Cambiar tema",
    nav_accueil: "Inicio",
    nav_actualites: "Noticias",
    site_information: "Sitio de información",
    nav_newsletter: "Boletín",
    nav_articles: "Artículos",
    nav_education: "Educación",
    nav_psychologie: "Psicología",
    nav_bon_a_savoir: "Secciones",
    nav_admin: "Admin",
    type_annonces: "Anuncios",
    type_insolite: "Insólito",
    type_savoir: "Bueno saber",
    nav_apropos: "Acerca de",
    nav_contact: "Contacto",
    a_la_une: "Destacado",
    tous: "Todos",
    articles_recents_titre: "Artículos recientes",
    voir_tous_articles_fleche: "Ver todos los artículos →",
    tous_articles_titre: "Todos los artículos",
    recherche_articles_placeholder: "Buscar un artículo…",
    recherche_articles_aria: "Buscar un artículo",
    bon_a_savoir_titre: "Secciones",
    rubriques_soustitre: "Anuncios, datos insólitos e información útil sobre educación, psicología y salud mental.",
    recherche_rubriques_placeholder: "Buscar en Secciones…",
    recherche_rubriques_aria: "Buscar en Secciones",
    voir_bon_a_savoir: "Ver todo →",
    voir_plus: "Ver más →",
    lire_bon_a_savoir: "Leer la guía →",
    lire_la_suite: "Leer más →",
    lire_article: "Leer artículo →",
    temps_lecture_suffixe: "min de lectura",
    auteur_role_pub: "Educa-Psy · Publicación",
    auteur_equipe: "Equipo Educa-Psy",
    rubriques_prefix: "Secciones · ",
    rubriques_similaires: "Descubre también en Secciones",
    partager_article: "Compartir este artículo:",
    partager_fiche: "Compartir esta ficha:",
    copier_lien: "Copiar enlace",
    copier_court: "Copiar",
    lien_copie: "✓ ¡Copiado!",
    lien_pret: "Enlace listo",
    en_savoir_plus: "Más información ↗",
    telecharger_pdf: "Descargar PDF",
    sources_liens_utiles: "Fuentes y enlaces útiles",
    sources_references: "Fuentes y referencias documentales",
    source_documentaire: "Fuente documental",
    source_scientifique: "Fuente científica",
    articles_similaires: "Artículos similares",
    voir_tous_articles: "Ver todos los artículos",
    cta_titre: "¿Necesita acompañamiento?",
    cta_description: "Educa-Psy le acompaña con servicios especializados adaptados a sus necesidades:",
    cta_service_psychologie: "Psicología",
    cta_service_education: "Educación",
    cta_service_accompagnement: "Acompañamiento",
    cta_bouton_contact: "Contactar a Educa-Psy →",
    footer_texte: "Noticias y recursos en educación y psicología.",
    footer_site_officiel: "Empresa Educa-Psy ↗",
    footer_confidentialite: "Política de privacidad",
    footer_droits: "Todos los derechos reservados.",
    page_precedente: "Página anterior",
    page_suivante: "Página siguiente",
    pagination_articles: "Paginación de artículos",
    image_precedente: "Imagen anterior",
    image_suivante: "Imagen siguiente",
    article_introuvable_titre: "Artículo no encontrado",
    article_introuvable_texte: "El artículo que busca no existe o ha sido movido.",
    retour_accueil: "← Volver al inicio",
    erreur_chargement_articles: "No se pudieron cargar los artículos en este momento.",
    aucun_article: "Aún no hay artículos publicados.",
    aucun_autre_article: "Aún no hay otros artículos.",
    aucun_article_filtre: "No hay artículos que coincidan por ahora — pruebe otra búsqueda o categoría.",
    aucune_rubrique: "Aún no hay contenido en Secciones.",
    rubriques_indisponibles: "El contenido de Secciones no está disponible temporalmente.",
    erreur_chargement_rubriques: "No se pudieron cargar las fichas de Secciones en este momento.",
    aucune_rubrique_filtre: "No se encontró contenido para esta selección.",
    rubrique_introuvable_titre: "Contenido no encontrado",
    rubrique_introuvable_texte: "No se especificó ninguna ficha de Secciones.",
    voir_rubriques: "Ver secciones",
    retour_rubriques: "Volver a secciones",
    fiche_introuvable_titre: "Ficha no encontrada",
    fiche_introuvable_texte: "Esta ficha no existe o ha sido eliminada.",
    titre_page_accueil: "Educa-Psy — Educación y psicología",
    titre_page_articles: "Todos los artículos — Educa-Psy",
    titre_page_emplois: "Secciones — Educa-Psy",
    titre_page_apropos: "Acerca de — Educa-Psy",
    titre_page_contact: "Contacto — Educa-Psy",
    titre_page_connexion: "Iniciar sesión — Educa-Psy",
    titre_page_abonnement: "Suscribirse al boletín — Educa-Psy",
    titre_page_desabonnement: "Cancelar suscripción — Educa-Psy",
    titre_page_confidentialite: "Política de privacidad — Educa-Psy",
    titre_page_404: "Página no encontrada (404) — Educa-Psy",
    apropos_titre: "Acerca de Educa-Psy",
    apropos_soustitre: "Un medio independiente dedicado a la actualidad en educación, psicología y bienestar.",
    apropos_mission_titre: "Nuestra misión",
    apropos_mission_p1: "Educa-Psy difunde noticias verificadas, análisis científicos y contenidos informativos sobre educación, psicología y acompañamiento psicológico y educativo.",
    apropos_mission_p2: "Nuestro objetivo: acercar el conocimiento científico al mayor número de personas — docentes, familias, estudiantes, profesionales de la salud mental y lectores curiosos.",
    apropos_contenu_titre: "Qué encontrará aquí",
    apropos_contenu_li1: "<strong>Noticias</strong>: análisis de informes internacionales (OMS, UNESCO, UNICEF) y hallazgos recientes.",
    apropos_contenu_li2: "<strong>Artículos de fondo</strong>: reportajes pedagógicos y análisis psicológicos accesibles para todos.",
    apropos_contenu_li3: "<strong>Secciones</strong>: anuncios, datos insólitos e información útil sobre educación, psicología y salud mental.",
    apropos_equipe_titre: "¿Quién dirige Educa-Psy?",
    apropos_equipe_p: "Educa-Psy está impulsado por <strong>Stanley Mazile</strong> y un equipo apasionado por la psicología y las ciencias de la educación. Visite nuestro sitio oficial para conocer nuestros servicios de acompañamiento o contactarnos.",
    apropos_cta_site: "Visitar el sitio oficial ↗",
    apropos_cta_contact: "Contáctenos",
    apropos_intro: "Educa-Psy es una empresa social haitiana fundada en 2022 por Stanley MAZILE y Clarens SIRENIS (dos psicólogos), con el apoyo de la Agencia Universitaria de la Francofonía (AUF Caribe) en el marco del programa RéSACE. Brinda servicios psicológicos y educativos de calidad accesibles para niños, jóvenes y mujeres vulnerables mediante alianzas sólidas y acompañamiento personalizado en los departamentos Sur, Oeste y Artibonite.",
    apropos_label_fondee: "Fundada en",
    apropos_label_basee: "Con sede en",
    apropos_label_deps: "Departamentos cubiertos",
    apropos_domaines_titre: "Áreas de acción",
    apropos_chip_1: "Apoyo psicológico",
    apropos_chip_2: "Educación inclusiva",
    apropos_chip_3: "Empoderamiento y mentoría",
    apropos_chip_4: "Artes y medios",
    apropos_chip_5: "Protección infantil",
    apropos_chip_6: "Desarrollo comunitario",
    apropos_cta_titre: "Descubrir nuestra misión completa",
    apropos_cta_desc: "Para conocer más sobre la misión, visión, proyectos y equipo de Educa-Psy, visite el portal oficial de la organización.",
    apropos_note: "Este sitio es el espacio editorial de Educa-Psy, dedicado a noticias y recursos sobre educación, psicología, bienestar y salud mental, emociones y apoyo psicosocial, así como a las secciones Anuncios, Insólito y Bueno saber — distinto del sitio institucional de la organización.",
    contact_titre: "Contacto",
    contact_soustitre: "¿Una pregunta o propuesta de colaboración? Escríbanos.",
    contact_nom: "Nombre",
    contact_nom_ph: "Su nombre",
    contact_email: "Correo electrónico",
    contact_email_ph: "usted@ejemplo.com",
    contact_sujet: "Asunto",
    contact_sujet_ph: "Asunto de su mensaje",
    contact_message: "Mensaje",
    contact_msg_ph: "Escriba su mensaje aquí…",
    contact_envoyer: "Enviar mensaje",
    contact_envoi_cours: "Enviando…",
    contact_succes: "¡Gracias! Su mensaje ha sido enviado.",
    contact_erreur: "Ocurrió un error. Inténtelo de nuevo.",
    contact_note: "Su mensaje se envía directamente al equipo de Educa-Psy.",
    contact_tel_titre: "📞 Teléfono",
    contact_email_titre: "✉️ Correo electrónico",
    contact_adresse_titre: "📍 Dirección",
    contact_reseaux_titre: "🌐 Redes oficiales",
    contact_maps_btn: "Abrir en Google Maps →",
    contact_autres_titre: "Otras formas de contactarnos",
    contact_site_officiel: "Sitio oficial:",
    contact_reseaux_label: "Redes:",
    auth_connexion: "Iniciar sesión",
    auth_soustitre: "Acceda a su espacio o cree una cuenta gratuita.",
    auth_google_btn: "Continuar con Google",
    auth_ou: "o",
    auth_inscription: "Registrarse",
    auth_email: "Correo electrónico",
    auth_mdp: "Contraseña",
    auth_mdp_ph: "••••••••",
    auth_bouton_connexion: "Iniciar sesión",
    auth_bouton_inscription: "Crear cuenta",
    auth_mdp_oublie: "¿Olvidó su contraseña?",
    auth_email_requis_reset: "Indique primero su correo electrónico arriba.",
    auth_reset_envoye: "Correo de restablecimiento enviado — revise su bandeja de entrada.",
    auth_deconnexion: "Cerrar sesión",
    auth_connecte_comme: "Conectado como",
    auth_lien: "Iniciar sesión",
    auth_err_invalid_email: "Correo electrónico no válido.",
    auth_err_user_not_found: "No existe ninguna cuenta con este correo.",
    auth_err_wrong_password: "Contraseña incorrecta.",
    auth_err_invalid_credential: "Correo o contraseña incorrectos.",
    auth_err_email_in_use: "Ya existe una cuenta con este correo.",
    auth_err_weak_password: "La contraseña debe tener al menos 6 caracteres.",
    auth_err_too_many: "Demasiados intentos. Inténtelo en unos minutos.",
    auth_err_popup_blocked: "Su navegador bloqueó la ventana emergente. Permita las ventanas emergentes para este sitio.",
    auth_err_popup_closed: "Inicio de sesión cancelado antes de finalizar.",
    auth_err_unauthorized: "Este dominio no está autorizado en Firebase Console.",
    auth_err_defaut: "Ocurrió un error. Inténtelo de nuevo.",
    newsletter_titre: "Suscríbase a nuestro boletín",
    newsletter_texte: "Reciba nuestros últimos artículos y secciones por correo.",
    newsletter_placeholder: "Su correo electrónico",
    newsletter_bouton: "Suscribirse",
    newsletter_succes: "¡Gracias por suscribirse!",
    abo_titre: "📬 Boletín Educa-Psy",
    abo_soustitre: "Reciba cada semana nuestros últimos artículos y recursos sobre educación, psicología, bienestar y salud mental, y emociones.",
    abo_email_ph: "ejemplo@correo.com",
    abo_bouton_gratuit: "Suscribirse gratis",
    abo_envoi_cours: "Enviando…",
    abo_succes_titre: "¡Bienvenido al boletín de Educa-Psy!",
    abo_succes_desc: "Se envió un correo de confirmación a",
    abo_erreur: "Ocurrió un error. Verifique su correo e inténtelo de nuevo.",
    abo_note_html: "Gratis · Sin spam · <a href=\"desabonnement.html?lang=es\">Cancelar</a> en cualquier momento",
    abo_decouvrir_articles: "Descubrir artículos →",
    champs_obligatoires: "Por favor, complete todos los campos obligatorios.",
    desabo_titre: "Cancelar suscripción",
    desabo_texte: "Ingrese el correo que desea retirar de nuestra lista.",
    desabo_bouton: "Cancelar suscripción",
    desabo_succes: "Se ha cancelado su suscripción con éxito.",
    desabo_erreur: "No encontramos este correo en nuestros suscriptores.",
    desabo_retour_accueil: "← Volver al inicio",
    desabo_reabonner_texte: "Puede volver a suscribirse en cualquier momento —",
    desabo_reabonner_lien: "haga clic aquí",
    lien_desabonnement: "Cancelar suscripción al boletín",
    breadcrumb_label: "Miga de pan",
    conf_titre: "Política de privacidad",
    conf_maj: "Última actualización: septiembre de 2026",
    conf_maj_date: "Última actualización: 13 de agosto de 2026",
    conf_intro_real: "Educa-Psy respeta su privacidad. Esta página explica qué datos se recopilan en este sitio, por qué y cómo puede gestionarlos.",
    conf_collecte_titre: "Datos que recopilamos",
    conf_collecte_contact: "<strong>Formulario de contacto</strong> — nombre, correo electrónico, asunto y mensaje, únicamente cuando nos escribe voluntariamente.",
    conf_collecte_nl: "<strong>Boletín</strong> — su correo electrónico, únicamente si se suscribe.",
    conf_collecte_compte: "<strong>Cuenta de usuario</strong> — correo electrónico y contraseña (almacenados de forma segura y cifrada por Firebase Authentication; nunca tenemos acceso en texto plano), únicamente si crea una cuenta.",
    conf_collecte_prefs: "<strong>Preferencias locales</strong> — su elección de tema (claro/oscuro) e idioma se guardan en su navegador (almacenamiento local), no se transmiten a nuestros servidores.",
    conf_usage_titre: "Cómo se utilizan estos datos",
    conf_usage_p: "Exclusivamente para responder a sus mensajes, enviarle el boletín si está suscrito y gestionar su cuenta si crea una. Nunca vendemos ni compartimos sus datos con terceros con fines comerciales.",
    conf_heberg_titre: "Alojamiento",
    conf_heberg_p: "Los datos se alojan mediante Firebase (Google). Su tratamiento está sujeto a las garantías de seguridad de Google, además de las reglas de acceso de Educa-Psy que limitan su lectura al equipo autorizado.",
    conf_droits_titre: "Sus derechos",
    conf_droits_p: "Puede solicitar consultar, corregir o eliminar sus datos (mensaje enviado, suscripción al boletín, cuenta de usuario) en cualquier momento escribiéndonos desde la página de <a href=\"contact.html?lang=es\">Contacto</a>.",
    conf_contact_titre: "Contáctenos",
    conf_contact_p: "Para cualquier pregunta sobre esta política, utilice nuestro <a href=\"contact.html?lang=es\">formulario de contacto</a>.",
    conf_h1: "1. ¿Quiénes somos?",
    conf_p1: "Educa-Psy (https://educa-psy.web.app) es una publicación digital dedicada a la educación, la psicología y la salud mental.",
    conf_h2: "2. Datos recopilados",
    conf_p2_intro: "Solo recopilamos los datos estrictamente necesarios para las funciones que utiliza voluntariamente:",
    conf_p2_li1: "<strong>Boletín:</strong> su correo electrónico se guarda en Firebase Firestore y se envía a Brevo únicamente para enviarle nuestras noticias y recursos. Puede cancelar su suscripción en cualquier momento desde la página <a href=\"desabonnement.html?lang=es\">Cancelar suscripción</a>.",
    conf_p2_li2: "<strong>Formulario de contacto:</strong> su nombre, correo, asunto y mensaje se conservan para responderle.",
    conf_p2_li3: "<strong>Autenticación:</strong> si crea una cuenta o inicia sesión con Google (Firebase Authentication), su correo se utiliza para gestionar su sesión.",
    conf_h3: "3. Almacenamiento local y cookies",
    conf_p3: "El sitio solo utiliza el almacenamiento local del navegador (<code>localStorage</code>) para recordar su preferencia de tema (claro u oscuro) e idioma (francés, inglés, criollo haitiano, español). No utilizamos rastreadores publicitarios.",
    conf_h4: "4. Compartición con terceros",
    conf_p4: "Sus datos nunca se venden ni ceden. Solo pasan por nuestros proveedores técnicos (Google Firebase para alojamiento y base de datos, EmailJS y Brevo para el envío de correos).",
    conf_h5: "5. Sus derechos",
    conf_p5: "De acuerdo con la normativa vigente, puede solicitar el acceso, rectificación o eliminación de sus datos personales en cualquier momento a través de nuestra <a href=\"contact.html?lang=es\">página de contacto</a>.",
    page_404_titre: "404 — Página no encontrada",
    page_404_desc: "La página o recurso que busca no existe, ha sido movido o no está disponible temporalmente.",
    page_404_recherche_placeholder: "Buscar un artículo, un tema...",
    page_404_retour_accueil: "← Volver al Inicio",
    page_404_explorer_articles: "Explorar Artículos",
    page_404_rubriques: "Secciones Recomendadas:",
    page_404_lien_scroll: "10 reglas para dejar el scroll y ser más productivo",
    page_404_lien_chine: "La inteligencia artificial se enseña desde los 6 años en China",
    page_404_lien_rubriques: "Explorar Secciones",
    btn_auto_trad: "Traducción automática (EN · HT · ES)",
    nav_auteur: "Stanley Mazile",
    titre_page_stanley: "Stanley Mazile — Psicólogo, autor y cofundador de Educa-Psy",
    auteur_kicker: "Psicólogo · Cofundador y autor principal de Educa-Psy",
    auteur_bio_p1: "Psicólogo haitiano y cofundador de Educa-Psy en 2022 junto a Clarens Sirenis, Stanley Mazile dedica su labor a hacer accesible el conocimiento sobre psicología, educación inclusiva y apoyo psicosocial para jóvenes, familias y comunidades.",
    auteur_bio_p2: "Con sede en Grand-Goâve y presencia en los departamentos del Sur, Oeste y Artibonito, publica en Educa-Psy análisis rigurosos respaldados por estudios científicos y datos de organismos internacionales (OMS, UNESCO, UNICEF, Banco Mundial) sobre salud mental y aprendizaje.",
    auteur_btn_articles: "Leer sus artículos ↓",
    auteur_btn_contact: "Contactar a Stanley Mazile →",
    auteur_fact_1_lbl: "Cofundador de Educa-Psy (con Clarens Sirenis)",
    auteur_fact_2_lbl: "Programa RéSACE (emprendimiento social)",
    auteur_fact_3_lbl: "Alcance en Sur, Oeste y Artibonito",
    auteur_fact_4_lbl: "Artículos y análisis científicos publicados",
    auteur_axes_titre: "Ejes editoriales y de compromiso",
    auteur_axe1_titre: "01. Psicología y salud mental",
    auteur_axe1_desc: "Análisis del malestar psicológico, prevención del suicidio, impacto de las crisis sociales en Haití y acceso a la atención psicosocial.",
    auteur_axe2_titre: "02. Educación y entorno digital",
    auteur_axe2_desc: "Estudio sobre el uso de pantallas, los algoritmos de vídeos cortos, la atención de los estudiantes y la inteligencia artificial en la escuela.",
    auteur_axe3_titre: "03. Divulgación científica",
    auteur_axe3_desc: "Síntesis clara de investigaciones revisadas por pares e informes internacionales para ofrecer referencias útiles a lectores y docentes.",
    auteur_articles_titre: "Publicaciones de Stanley Mazile",
    auteur_articles_soustitre: "Explora todos sus artículos y análisis recientes por temática.",
    auteur_cta_titre: "Colaborar o solicitar acompañamiento",
    auteur_cta_desc: "Para invitaciones, alianzas educativas, talleres o acompañamiento psicosocial junto al equipo de Educa-Psy.",
    auteur_cta_apropos: "Acerca de Educa-Psy"
  }
};

function titrePageSelonChemin() {
  const nom = (window.location.pathname.split("/").pop() || "index.html").toLowerCase();
  const carte = {
    "": "titre_page_accueil",
    "index.html": "titre_page_accueil",
    "articles.html": "titre_page_articles",
    "emplois.html": "titre_page_emplois",
    "stanley-mazile.html": "titre_page_stanley",
    "a-propos.html": "titre_page_apropos",
    "contact.html": "titre_page_contact",
    "connexion.html": "titre_page_connexion",
    "abonnement.html": "titre_page_abonnement",
    "desabonnement.html": "titre_page_desabonnement",
    "politique-de-confidentialite.html": "titre_page_confidentialite",
    "404.html": "titre_page_404"
  };
  return carte[nom] || "";
}

function mettreAJourLiensLocalises(langue) {
  const l = normaliserCodeLangue(langue) || "fr";
  const prefixe = l === "fr" ? "/" : `/${l}/`;
  const surPrefixeNonFr = Boolean(langueDepuisChemin());

  document.querySelectorAll("a[href]").forEach(a => {
    if (a.classList.contains("article-link") || a.getAttribute("target") === "_blank") return;
    const rawHref = a.getAttribute("href");
    if (!rawHref || rawHref.startsWith("#") || rawHref.startsWith("mailto:") || rawHref.startsWith("tel:")) return;
    if (/^https?:\/\//i.test(rawHref)) return;

    let url;
    try {
      url = new URL(rawHref, window.location.origin + window.location.pathname);
    } catch (_) {
      return;
    }
    if (url.origin !== window.location.origin) return;

    let chemin = url.pathname.replace(/^\/(en|ht|es)(\/|$)/i, "/");
    if (!chemin.startsWith("/")) chemin = "/" + chemin;
    const nomFichier = (chemin === "/" ? "index.html" : chemin.replace(/^\//, "")).toLowerCase();

    if (nomFichier === "admin.html" || nomFichier.startsWith("images/")) return;

    const hash = url.hash || "";

    if (nomFichier === "index.html") {
      a.setAttribute("href", prefixe + hash);
      return;
    }

    if (PAGES_UTILITAIRES_RACINE.has(nomFichier)) {
      if (l === "fr") url.searchParams.delete("lang");
      else url.searchParams.set("lang", l);
      const q = url.searchParams.toString();
      a.setAttribute("href", "/" + nomFichier + (q ? "?" + q : "") + hash);
      return;
    }

    if (PAGES_LISTES_LOCALISEES.has(nomFichier)) {
      url.searchParams.delete("lang");
      const q = url.searchParams.toString();
      a.setAttribute("href", prefixe + nomFichier + (q ? "?" + q : "") + hash);
      return;
    }

    if (PAGES_FR_UNIQUEMENT.has(nomFichier)) {
      url.searchParams.delete("lang");
      const q = url.searchParams.toString();
      a.setAttribute("href", "/" + nomFichier + (q ? "?" + q : "") + hash);
      return;
    }

    // Pages statiques d'articles et fiches Rubriques (toutes générées dans /en/, /ht/, /es/)
    if (nomFichier.endsWith(".html") && !nomFichier.includes("/")) {
      if (surPrefixeNonFr || l !== "fr") {
        url.searchParams.delete("lang");
        const q = url.searchParams.toString();
        a.setAttribute("href", prefixe + nomFichier + (q ? "?" + q : "") + hash);
      } else {
        url.searchParams.delete("lang");
        const q = url.searchParams.toString();
        a.setAttribute("href", "/" + nomFichier + (q ? "?" + q : "") + hash);
      }
    }
  });
}

function appliquerTraductions(langue) {
  const dico = TRADUCTIONS[langue] || TRADUCTIONS.fr;

  document.querySelectorAll("[data-i18n]").forEach(el => {
    const cle = el.dataset.i18n;
    if (dico[cle]) el.textContent = dico[cle];
  });

  document.querySelectorAll("[data-i18n-html]").forEach(el => {
    const cle = el.dataset.i18nHtml;
    if (dico[cle]) el.innerHTML = dico[cle];
  });

  document.querySelectorAll("[data-i18n-placeholder]").forEach(el => {
    const cle = el.dataset.i18nPlaceholder;
    if (dico[cle]) el.setAttribute("placeholder", dico[cle]);
  });

  document.querySelectorAll("[data-i18n-aria]").forEach(el => {
    const cle = el.dataset.i18nAria;
    if (dico[cle]) el.setAttribute("aria-label", dico[cle]);
  });

  document.querySelectorAll("[data-i18n-title]").forEach(el => {
    const cle = el.dataset.i18nTitle;
    if (dico[cle]) el.setAttribute("title", dico[cle]);
  });

  const cleTitre = document.body?.dataset?.pageTitle || titrePageSelonChemin();
  if (cleTitre && dico[cleTitre]) {
    document.title = dico[cleTitre];
  }

  document.documentElement.lang = langue;
  initEnteteEtPied(langue);
  if (typeof appliquerThemeActuel === "function") appliquerThemeActuel();
  mettreAJourLiensLocalises(langue);
}

function urlVarianteLangue(langue) {
  const nomCourant = (window.location.pathname.split("/").pop() || "").toLowerCase();
  if (PAGES_FR_UNIQUEMENT.has(nomCourant)) return "";
  const l = normaliserCodeLangue(langue);
  if (!l) return "";
  const alt = document.querySelector(`link[rel="alternate"][hreflang="${l}"]`);
  if (alt && alt.href) {
    try {
      const raw = new URL(alt.href, window.location.origin);
      const u = new URL(raw.pathname + raw.search + raw.hash, window.location.origin);
      const cur = new URL(window.location.href);
      // Conserve d'éventuels paramètres utiles (?cat=, ?type=) mais jamais ?lang=
      cur.searchParams.delete("lang");
      if (cur.searchParams.toString() && !u.search) {
        u.search = cur.search;
      }
      u.hash = cur.hash;
      return u.toString();
    } catch (_) {
      return alt.href;
    }
  }
  return "";
}

function initLangue() {
  const select = document.getElementById("lang-select");
  const params = new URLSearchParams(window.location.search);
  const pathLang = langueDepuisChemin();
  const paramLang = normaliserCodeLangue(params.get("lang"));
  let savedLang = "";
  try { savedLang = normaliserCodeLangue(localStorage.getItem("educapsy-langue")); } catch (_) {}

  const bot = estRobotIndexation();
  const autoLang = bot ? "fr" : detecterLangueNavigateur();

  // Priorité : ?lang= explicite > préfixe d'URL (/en/, /ht/, /es/) > préférence sauvegardée > navigateur
  let langueChoisie = paramLang || pathLang || savedLang || autoLang || "fr";

  // Redirection automatique propre vers /en/, /ht/ ou /es/ si disponible (hors bots et hors boucle)
  if (!bot) {
    if (paramLang && paramLang !== pathLang) {
      const cibleParam = urlVarianteLangue(paramLang);
      if (cibleParam) {
        try { localStorage.setItem("educapsy-langue", paramLang); } catch (_) {}
        if (new URL(cibleParam).pathname !== window.location.pathname) {
          window.location.replace(cibleParam);
          return;
        }
      }
    } else if (!pathLang && !paramLang && langueChoisie !== "fr") {
      const cibleAuto = urlVarianteLangue(langueChoisie);
      if (cibleAuto) {
        try { localStorage.setItem("educapsy-langue", langueChoisie); } catch (_) {}
        if (new URL(cibleAuto).pathname !== window.location.pathname) {
          window.location.replace(cibleAuto);
          return;
        }
      }
    }
  }

  // Si on est sur une route /en/, /ht/ ou /es/ sans ?lang=, le chemin fait foi
  if (pathLang && !paramLang) {
    langueChoisie = pathLang;
  }

  try { localStorage.setItem("educapsy-langue", langueChoisie); } catch (_) {}
  appliquerTraductions(langueChoisie);

  if (select) {
    select.value = langueChoisie;
    select.addEventListener("change", () => {
      const nouvelleLangue = normaliserCodeLangue(select.value) || "fr";
      try { localStorage.setItem("educapsy-langue", nouvelleLangue); } catch (_) {}

      const cible = urlVarianteLangue(nouvelleLangue);
      if (cible) {
        try {
          if (new URL(cible).pathname !== window.location.pathname) {
            window.location.href = cible;
            return;
          }
        } catch (_) {}
      }

      appliquerTraductions(nouvelleLangue);

      const url = new URL(window.location.href);
      if (nouvelleLangue === "fr") url.searchParams.delete("lang");
      else url.searchParams.set("lang", nouvelleLangue);
      window.history.replaceState({}, "", url);

      window.dispatchEvent(new CustomEvent("educapsy-langue-changee", { detail: nouvelleLangue }));
    });
  }
}

/* ---------- Aide de traduction automatique (client + admin, avec cache) ---------- */

const CACHE_TRADUCTION_MEM = new Map();
const CLE_SESSION_TRAD = "educapsy-tr-cache-v1";

function lireCacheSessionTrad() {
  try {
    const brut = sessionStorage.getItem(CLE_SESSION_TRAD);
    return brut ? JSON.parse(brut) : {};
  } catch (_) {
    return {};
  }
}

function ecrireCacheSessionTrad(cle, valeur) {
  try {
    const obj = lireCacheSessionTrad();
    const cles = Object.keys(obj);
    if (cles.length > 200) {
      cles.slice(0, 50).forEach(k => delete obj[k]);
    }
    obj[cle] = valeur;
    sessionStorage.setItem(CLE_SESSION_TRAD, JSON.stringify(obj));
  } catch (_) {}
}

async function traduireTexteAuto(texte, langueCible, langueSource = "fr") {
  const brut = String(texte || "");
  const tl = normaliserCodeLangue(langueCible);
  const sl = normaliserCodeLangue(langueSource) || "fr";
  if (!brut.trim() || !tl || tl === sl) return brut;

  const cleCache = `${sl}->${tl}:${brut}`;
  if (CACHE_TRADUCTION_MEM.has(cleCache)) return CACHE_TRADUCTION_MEM.get(cleCache);

  const sessionCache = lireCacheSessionTrad();
  if (typeof sessionCache[cleCache] === "string") {
    CACHE_TRADUCTION_MEM.set(cleCache, sessionCache[cleCache]);
    return sessionCache[cleCache];
  }

  // Protéger les images Markdown, vidéos YouTube et URLs brutes contre toute altération
  const jetons = [];
  const proteger = (val) => {
    const token = `[[EP_TK_${jetons.length}]]`;
    jetons.push(val);
    return token;
  };

  let prepare = brut
    .replace(/!\[youtube\]\([^)]+\)/gi, m => proteger(m))
    .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_, alt, url) => `![${alt}](${proteger(url)})`)
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) => `[${label}](${proteger(url)})`)
    .replace(/(https?:\/\/[^\s)<>]+)/g, m => proteger(m));

  // Découper en morceaux <= 1400 caractères par lignes pour fiabilité GET
  const lignes = prepare.split("\n");
  const paquets = [];
  let courant = "";
  for (const ligne of lignes) {
    if ((courant + "\n" + ligne).length > 1400 && courant) {
      paquets.push(courant);
      courant = ligne;
    } else {
      courant = courant ? courant + "\n" + ligne : ligne;
    }
  }
  if (courant) paquets.push(courant);

  try {
    const traduits = [];
    for (const q of paquets) {
      if (!q.trim()) {
        traduits.push(q);
        continue;
      }
      const endpoint = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(q)}`;
      const res = await fetch(endpoint);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const morceaux = Array.isArray(json?.[0]) ? json[0].map(p => p?.[0] || "").join("") : q;
      traduits.push(morceaux);
    }

    let resultat = traduits.join("\n");
    jetons.forEach((val, idx) => {
      const reToken = new RegExp(`\\[\\[\\s*EP_TK_${idx}\\s*\\]\\]`, "gi");
      resultat = resultat.replace(reToken, () => val);
    });

    CACHE_TRADUCTION_MEM.set(cleCache, resultat);
    ecrireCacheSessionTrad(cleCache, resultat);
    return resultat;
  } catch (err) {
    console.warn("[i18n] Traduction automatique indisponible :", err);
    return brut;
  }
}

async function traduireBlocsAuto(blocs, langueCible, langueSource = "fr") {
  if (!Array.isArray(blocs)) return [];
  const res = [];
  for (const b of blocs) {
    if (typeof b !== "string" || !b.trim()) {
      res.push(b);
      continue;
    }
    if (b.trim().startsWith("!carousel") || b.trim().startsWith("![youtube](")) {
      res.push(b);
      continue;
    }
    res.push(await traduireTexteAuto(b, langueCible, langueSource));
  }
  return res;
}

window.EducaPsyI18n = {
  langues: LANGUES_SUPPORTEES,
  langue: langueActuelle,
  texte(cle) {
    const l = langueActuelle();
    const dico = TRADUCTIONS[l] || TRADUCTIONS.fr;
    return dico[cle] || TRADUCTIONS.fr[cle] || cle;
  },
  formaterDate,
  formaterDateComplete,
  mettreAJourLiensLocalises,
  traduireTexteAuto,
  traduireBlocsAuto
};

/* ---------- Lancement ---------- */

document.addEventListener("DOMContentLoaded", () => {
  initTheme();
  initMenuMobile();
  initSousMenus();
  initFiltresCategories();
  initLangue();
});
