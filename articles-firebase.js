/* ============================================================
   EDUCA-PSY — articles-firebase.js
   ============================================================
   Optimisé pour la VITESSE à l'échelle actuelle (~50 articles) :
   un seul chargement Firestore (orderBy simple, sans filtre —
   donc aucun index composite requis), mis en cache en mémoire.
   Ensuite, filtrage par catégorie, recherche et pagination sont
   100% instantanés côté client, sans aucun aller-retour réseau
   supplémentaire.

   Si le volume d'articles grossit significativement plus tard
   (plusieurs centaines), cette approche « tout en mémoire »
   redeviendra limitante — on pourra alors repasser à des requêtes
   Firestore paginées ciblées (cette approche a déjà été codée
   dans une version précédente et peut être réappliquée).
   ============================================================ */

import { db } from "./firebase-config.js";
import {
  collection, getDocs, doc, getDoc, query, orderBy
} from "https://www.gstatic.com/firebasejs/12.17.1/firebase-firestore.js";

const MOIS_FR = ["janvier","février","mars","avril","mai","juin","juillet",
                  "août","septembre","octobre","novembre","décembre"];

const NB_RECENTS_ACCUEIL = 3;   // articles récents affichés sur l'accueil
const TAILLE_PAGE_ARTICLES = 9; // articles par page sur articles.html

let cacheArticles = null;
let promesseChargement = null;

const LANGUE_CHEMIN_INITIAL = (() => {
  if (typeof window === "undefined") return "fr";
  const m = window.location.pathname.match(/^\/(en|ht|es)(\/|$)/i);
  return m ? m[1].toLowerCase() : "fr";
})();

function langueActuelle() {
  if (typeof window !== "undefined" && window.EducaPsyI18n && typeof window.EducaPsyI18n.langue === "function") {
    return window.EducaPsyI18n.langue();
  }
  if (typeof window !== "undefined") {
    const m = window.location.pathname.match(/^\/(en|ht|es)(\/|$)/i);
    if (m) return m[1].toLowerCase();
    try {
      return localStorage.getItem("educapsy-langue") || document.documentElement.lang || "fr";
    } catch (_) {}
  }
  return "fr";
}

function tI18n(cle, defaut) {
  if (typeof window !== "undefined" && window.EducaPsyI18n && typeof window.EducaPsyI18n.texte === "function") {
    const val = window.EducaPsyI18n.texte(cle);
    if (val && val !== cle) return val;
  }
  return defaut || cle;
}

function echapperHTML(texte) {
  if (typeof document === "undefined") return String(texte == null ? "" : texte);
  const div = document.createElement("div");
  div.textContent = texte == null ? "" : String(texte);
  return div.innerHTML;
}

function champLocale(article, champ, langue) {
  if (!langue || langue === "fr") return article[champ] || "";
  return article[`${champ}_${langue}`] || article[champ] || "";
}

function formaterDateFirestore(valeur, langue = langueActuelle()) {
  if (!valeur) return "";
  if (typeof window !== "undefined" && window.EducaPsyI18n && typeof window.EducaPsyI18n.formaterDate === "function") {
    return window.EducaPsyI18n.formaterDate(valeur, langue);
  }
  const d = valeur.toDate ? valeur.toDate() : new Date(valeur);
  if (isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MOIS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function retirerAccents(texte) {
  return String(texte || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function slugify(texte) {
  return retirerAccents(texte.toLowerCase())
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/* Table de correspondance : nom complet de catégorie -> slug court
   utilisé pour les classes CSS de couleur (tag-*, cat-*). */
const CATEGORIES_SLUGS_COURTS = {
  "education": "education",
  "psychologie": "psychologie"
};

function normaliserCategorieArticle(categorie) {
  const norm = retirerAccents((categorie || "").toLowerCase()).trim();
  if (norm === "education") return "Éducation";
  return "Psychologie";
}

function libelleCategorieLocal(categorie) {
  const norm = retirerAccents((categorie || "").toLowerCase()).trim();
  if (norm === "education") return tI18n("nav_education", "Éducation");
  if (norm === "psychologie") return tI18n("nav_psychologie", "Psychologie");
  return categorie || "";
}

const ARTICLES_REMPLACES_IDS = new Set([
  "prSpdLauQLcV0dTtbkZg", // Ancien article du 30 août remplacé par l'article sur les biais psychologiques
  "7tN49aVMYojupjgakbFx", // Ancien article du 1er septembre (Google AI Studio) remplacé par l'article Psychologie sur GTA 6
  "154FNePdwLYBkVisiAHC", // Ancien article archivé
  "rjPnqv3hl8FPCvoytPp1", // Ancien article archivé
  "yfiwSpHNVTyrUKguSHkn", // Ancien article archivé
  "cyu8VawYtQoQv9TG1CTZ", // Ancien article archivé
  "QEs26nevr56n4DcEqDLU", // Ancien article archivé
  "BGKD1Wsb689SDnNBftAY", // Ancien article GTA 6 remplacé par la nouvelle enquête sur l'apprentissage du jeu et l'addiction sur TikTok
  "g4uAUT6aEheuPJ7boFfN", // Ancien article OMS remplacé par l'article sur la dépression et les idées suicidaires sur les réseaux sociaux en Haïti
  "VWs1ensdbM0xPgA4LnQp", // Ancien article Sommet de Santiago remplacé par l'article sur la pénurie de médecins et de psychologues en Haïti
  "akt5RsrVb8bmQMjct2IK", // Ancien article sur les 7 000 pas par jour remplacé par l'article sur l'apprentissage de l'IA dès 6 ans en Chine
  "R6Rzgxhcheq21eEtMycz", // Ancien article sur les 273 millions d'enfants hors de l'école remplacé par l'article sur les 10 règles pour arrêter le scroll et devenir plus productif
  "1ZSdmhszWeh8n67e6Kkp", // Ancien article archivé (santé mentale adolescents)
  "2ypyzNF82Wzn5bB8Oeqd", // Ancien article archivé (harcèlement scolaire UNESCO)
  "5wSMMN8scBbkpgmEJiIP", // Ancien article archivé (stress pas toujours ennemi)
  "8hkNX9CfpQt6fz6cVu1V", // Ancien article archivé (dormir pour apprendre)
  "8oFJN01y0HvaJClxbVEH", // Ancien article archivé (bâillement contagieux)
  "98cOL1f03l82I3jwY6Ko", // Ancien article archivé (climat et scolarité 171M élèves)
  "A3zr5HFP5WLhYZqki8S4", // Ancien article archivé (243 000 élèves privés d'école en Haïti)
  "GgnPv9V65XYOABxDWXXI", // Ancien article archivé (estime de soi adolescents)
  "SpX7usOO2IeJ04MUPV0b", // Ancien article archivé (santé mentale au travail)
  "U1ARYygd2jn9lOizd4yi", // Ancien article archivé (état d'esprit de croissance)
  "Yz5rXK0iRXRJq4EZGZAu", // Ancien article archivé (changer une habitude)
  "aYeMtEEDgJhNXxX3lIaA", // Ancien article archivé (Journée mondiale sida 2026)
  "i6XhjNmpfYxmYlZCjJcl", // Ancien article archivé (réussite scolaire milieux défavorisés)
  "o0Cjbd65xLllH8eVUrjf", // Ancien article archivé (5 biais psychologiques)
  "pcB2bkSWnlggt7LJQzOX", // Ancien article archivé (devoirs utiles ou pas)
  "pfLJKfGkGNXjfNx9xF4X", // Ancien article archivé (une personne sur six seule OMS)
  "rMkOjBx8e70CUa0ag7A8", // Ancien article archivé (santé mentale Haïti urgence invisible)
  "ZyyASVV8lSL4euG1r7cQ", // Article supprimé : 37 milliards de dollars pour 2027 (appel humanitaire ONU)
  "V03cx37ZjRe4Dzz3F8cY"  // Article supprimé : PISA 2025 (lecture et mathématiques)
]);

function urlArticleCanonique(article, langue = langueActuelle()) {
  if (article && article.urlStatique) {
    const propre = String(article.urlStatique).replace(/^\/+/, "");
    if (article.frUniquement) return `/${propre}`;
    return langue === "fr" ? `/${propre}` : `/${langue}/${propre}`;
  }
  return `/article.html?id=${encodeURIComponent(article ? article.id : "")}${langue && langue !== "fr" ? `&lang=${encodeURIComponent(langue)}` : ""}`;
}

function absolutiserSrcImage(url) {
  if (!url) return "/images/logo.webp";
  if (/^https?:\/\//i.test(url) || url.startsWith("/")) return url;
  return "/" + url.replace(/^\.?\//, "");
}

function majLiensLocalises(langue) {
  if (typeof window !== "undefined" && window.EducaPsyI18n && typeof window.EducaPsyI18n.mettreAJourLiensLocalises === "function") {
    window.EducaPsyI18n.mettreAJourLiensLocalises(langue);
  }
}

const PHOTO_AUTEUR_STANLEY = "/images/stanley-mazile.webp";

function estAuteurStanley(nomAuteur) {
  return /stanley\s+mazile/i.test(nomAuteur || "");
}

function urlAuteurStanley(langue = langueActuelle()) {
  const l = langue && langue !== "fr" ? langue : "";
  return l ? `/${l}/stanley-mazile.html` : "/stanley-mazile.html";
}

function avatarAuteurHTML(nomAuteur) {
  const nom = (nomAuteur && nomAuteur !== "Équipe Educa-Psy")
    ? nomAuteur
    : tI18n("auteur_equipe", "Équipe Educa-Psy");
  if (estAuteurStanley(nom)) {
    return `<img class="author-avatar author-avatar--photo" src="${PHOTO_AUTEUR_STANLEY}" alt="Stanley Mazile" width="42" height="42" loading="lazy">`;
  }
  const initiales = nom
    .split(/\s+/)
    .map(p => p[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase() || "EP";
  return `<span class="author-avatar">${echapperHTML(initiales)}</span>`;
}

function miniatureAuteurCarteHTML(nomAuteur) {
  if (!estAuteurStanley(nomAuteur)) return "";
  return `<img class="article-card-author-thumb" src="${PHOTO_AUTEUR_STANLEY}" alt="Stanley Mazile" width="22" height="22" loading="lazy" decoding="async">`;
}

const ARTICLES_PUBLIES_LOCAUX = [
  {
    id: "gta-6-tiktok-addiction",
    urlStatique: "gta-6-psychologie.html",
    aLaUne: true,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-05T12:00:00.000Z",
    dateModif: "2026-12-05T12:00:00.000Z",
    image: "/images/gta6-lancement.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Panneau publicitaire annonçant la sortie de Grand Theft Auto VI le 19 novembre 2026 à New York (CC BY-SA 4.0 / Jakwaka)",
    motsCles: "GTA 6, TikTok, addiction jeu vidéo, apprentissage, attention, mémoire, dopamine, trouble du jeu vidéo OMS, Educa-Psy",
    titre: "GTA 6 : quand l'apprentissage du jeu devient une addiction sur TikTok",
    resume: "Tutoriels express, astuces cachées et clips en boucle : depuis la sortie de GTA 6, des millions de jeunes « apprennent » le jeu sur TikTok. Mais entre stimulation par la dopamine, perte d'attention et fatigue scolaire, les recherches scientifiques montrent comment ce mélange entre jeu vidéo et vidéos courtes peut basculer vers l'addiction.",
    contenu: [
      "Depuis la sortie mondiale de **Grand Theft Auto VI** le 19 novembre 2026 — près de 3,8 milliards de dollars de ventes dès le premier jour selon Take-Two — le jeu ne se vit plus seulement manette en main. Sur **TikTok**, des millions de vidéos courtes décortiquent chaque mission, chaque secret de Vice City et chaque technique pour progresser plus vite. Pour de nombreux collégiens, lycéens et étudiants, regarder ces clips fait désormais partie de l'apprentissage du jeu.",
      "Le glissement est subtil : au départ, on cherche une astuce de 30 secondes pour réussir un braquage ou comprendre une mécanique complexe. Une heure plus tard, le fil « Pour toi » continue d'enchaîner extraits spectaculaires, défis viraux et réactions en chaîne. **Quand l'envie d'apprendre le jeu rencontre l'algorithme des vidéos courtes**, la frontière entre curiosité ludique et comportement addictif devient très mince.",
      "## 1. Apprendre en jouant : un besoin sain détourné par la boucle TikTok",
      "![Joueur tenant une manette PlayStation 5 DualSense, support du lancement de GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Sur le plan psychologique, vouloir comprendre et maîtriser un monde ouvert comme GTA 6 repose sur des mécanismes sains. La théorie de l'autodétermination (Ryan et Deci, 2000) montre que le jeu nourrit trois besoins humains fondamentaux : l'**autonomie** (choisir son parcours), la **compétence** (progresser et résoudre des défis) et le **lien social** (partager ses découvertes avec une communauté).",
      "Le problème apparaît lorsque cet apprentissage bascule vers la consommation passive et répétitive sur TikTok. Comme l'expliquent les neurosciences de la motivation (Berridge et Robinson, 2016), l'anticipation d'une récompense imprévisible libère de la **dopamine** et entretient le désir (*wanting*). Une étude récente menée auprès de **620 joueurs** par Enrico Gandolfi et Ilker Soyturk (2026) dans l'*International Journal of Mental Health and Addiction* confirme d'ailleurs que les symptômes addictifs du jeu vidéo sont directement corrélés non seulement au temps passé manette en main, mais aussi **au temps passé sur les réseaux sociaux dédiés au jeu**.",
      "## 2. « Cerveau TikTok » : quand les clips courts sabotent l'attention et la mémoire",
      "Passer sans pause d'un clip de 20 secondes sur GTA 6 à un exercice de mathématiques ou à la lecture d'un cours place le cerveau dans une situation de choc cognitif. Plusieurs recherches publiées entre 2025 et 2026 mesurent précisément cet impact sur l'apprentissage réel.",
      "* **Attention fragmentée et mémoire en baisse :** Dans une étude publiée en 2025 dans la revue *Healthcare* auprès de **1 029 étudiants**, Obada Al-Leimon et ses collègues montrent que la moitié des jeunes interrogés présentent un usage modéré à élevé d'addiction aux vidéos courtes. Ce niveau d'addiction est associé à de **moins bonnes moyennes scolaires** et à **moins d'heures d'étude**, l'altération de l'attention jouant le rôle de passerelle directe vers la baisse de la mémoire.",
      "* **Épuisement scolaire (« TikTok brain ») :** En 2026, une équipe dirigée par Yanning Chen (*Frontiers in Psychology*, 500 étudiants) démontre que l'addiction aux vidéos courtes entretient une recherche permanente de surstimulation émotionnelle — le « cerveau TikTok » — qui entraîne un déclin de l'attention perçue et nourrit le **burn-out d'apprentissage**.",
      "* **Vulnérabilité chez les adolescents :** La même année, une étude portant sur **1 719 élèves du secondaire** (Wang et al., *Frontiers in Psychology*, 2026) confirme que l'addiction aux vidéos courtes prédit directement l'épuisement scolaire, en partie à travers la dégradation de l'équilibre émotionnel.",
      "## 3. Ce que la combinaison jeu excessif + vidéos courtes coûte aux résultats scolaires et au sommeil",
      "![Ocean Drive la nuit à Miami Beach, l'atmosphère néon Art déco qui inspire Vice City dans GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "Les effets ne se limitent pas à la distraction devant les devoirs. Lorsque la passion pour un titre comme GTA 6 déborde sur des heures de visionnage nocturne sur TikTok, deux piliers de l'éducation sont touchés : les fonctions cognitives et le sommeil.",
      "Dès 2020, une étude publiée dans *Child and Adolescent Psychiatry and Mental Health* par Youssef Farchakh et ses collègues auprès de **566 écoliers âgés de 9 à 13 ans** a montré qu'une dépendance élevée aux jeux vidéo était associée à une baisse significative de la **mémoire épisodique**, de la **mémoire de travail**, de la **résolution de problèmes**, de l'**attention clinique** ainsi que des compétences en **lecture** et en **expression écrite**.",
      "De son côté, une recherche menée auprès de **1 629 lycéens** par Li Jiang et Yizoon Yoo (*BMC Psychology*, 2024) révèle que **31,06 %** des adolescents souffrent de troubles du sommeil liés à l'addiction aux vidéos courtes — un effet à la fois direct (62,4 %) et amplifié par l'anxiété sociale (37,6 %). Or, sans sommeil profond, le cerveau consolide beaucoup plus difficilement les leçons apprises durant la journée. L'Organisation mondiale de la santé rappelle d'ailleurs dans la **CIM-11** que le **trouble du jeu vidéo (6C51)** devient pathologique précisément lorsqu'il prend le pas sur le sommeil, la scolarité et la vie sociale pendant au moins douze mois.",
      "## Comment apprendre et profiter du jeu sans se laisser piéger par TikTok ?",
      "Jouer à GTA 6 ou regarder des astuces en ligne n'est pas problématique en soi. Tout l'enjeu consiste à reprendre le contrôle sur l'attention et sur le rythme des écrans :",
      "* **Séparer recherche ciblée et défilement infini :** Si vous bloquez sur une mission, cherchez l'astuce précise sur un guide écrit ou une vidéo dédiée, puis fermez l'application sans entrer dans le fil continu de TikTok.",
      "* **Respecter un couvre-feu d'écran :** Couper les vidéos courtes et la console au moins 45 à 60 minutes avant de dormir protège la qualité du sommeil et la mémoire scolaire.",
      "* **Réentraîner l'attention longue :** Après une session de jeu, privilégier des tâches sans coupure numérique (blocs d'étude de 25 minutes téléphone hors de vue, lecture, activité physique) afin d'aider le cerveau à tolérer à nouveau un effort calme et continu.",
      "Sources :\n[1] Gandolfi, E. & Soyturk, I. (2026). « Investigating Problematic Gaming Among Current U.S. players: Exploring the Multidimensionality of the Internet Gaming Disorder Scale-Short Form », International Journal of Mental Health and Addiction. DOI : 10.1007/s11469-026-01757-6\n[2] Al-Leimon, O., Pan, W., Jaber, A.-R., Al-Leimon, A., Jaber, A. R., Aljahalin, M. & Dardas, L. A. (2025). « Reels to Remembrance: Attention Partially Mediates the Relationship Between Short-Form Video Addiction and Memory Function Among Youth », Healthcare, 13(3), 252. DOI : 10.3390/healthcare13030252 (PMC11817371)\n[3] Chen, Y., Hu, J., Cheng, L. & Arrasyid, M. I. (2026). « From short-form video addiction to burnout: exploring the role of emotional enhancement (TikTok brain) and perceived video-attributed attentional decline through the I-PACE model », Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1910124\n[4] Wang, Q., Li, H., Li, F., Liu, H., Lan, Z. & Yu, S. (2026). « Short-form video addiction and academic burnout in adolescence: the mediating role of emotional state and the moderating role of grade level », Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1864012\n[5] Farchakh, Y., Haddad, C., Sacre, H., Obeid, S., Salameh, P. & Hallit, S. (2020). « Video gaming addiction and its association with memory, attention and learning skills in Lebanese children », Child and Adolescent Psychiatry and Mental Health, 14(1). DOI : 10.1186/s13034-020-00353-3\n[6] Jiang, L. & Yoo, Y. (2024). « Adolescents’ short-form video addiction and sleep quality: the mediating role of social anxiety », BMC Psychology, 12(1). DOI : 10.1186/s40359-024-01865-9\n[7] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », American Psychologist, 71(8), p. 670-679.\n[8] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory and the Facilitation of Intrinsic Motivation, Social Development, and Well-Being », American Psychologist, 55(1), p. 68-78.\n[9] Organisation mondiale de la santé (2019). Classification internationale des maladies (CIM-11) : Trouble du jeu vidéo (6C51)."
    ],
    titre_en: "GTA 6: When Learning the Game Turns Into a TikTok Addiction",
    resume_en: "Quick tutorials, hidden tricks, and endless clips: since GTA 6 launched, millions of youth have been 'learning' the game on TikTok. Scientific studies reveal how mixing video games with short-form feeds drives dopamine loops, attention loss, and academic burnout.",
    contenu_en: [
      "Since **Grand Theft Auto VI** launched worldwide on November 19, 2026 — generating nearly $3.8 billion in day-one sales according to Take-Two — the game is no longer experienced only with a controller in hand. On **TikTok**, millions of short clips dissect every mission, Vice City secret, and shortcut to level up faster. For many middle school, high school, and university students, watching those reels has become part of learning the game.",
      "The shift is subtle: it starts with looking up a 30-second tip to beat a heist or master a mechanic. An hour later, the 'For You' feed is still serving rapid-fire stunts, viral edits, and reaction clips. **When the urge to learn a game meets short-form video algorithms**, the line between playful curiosity and addictive scrolling blurs fast.",
      "## 1. Learning Through Play: A Healthy Drive Hijacked by the TikTok Loop",
      "![Player holding a PlayStation 5 DualSense controller at the launch of GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Psychologically, wanting to understand and master an open world like GTA 6 taps into healthy human drives. Self-determination theory (Ryan & Deci, 2000) shows that games satisfy three basic psychological needs: **autonomy** (making choices), **competence** (improving skills), and **relatedness** (connecting with a community).",
      "Trouble begins when active skill-building shifts into passive, repetitive scrolling on TikTok. As motivation neuroscience explains (Berridge & Robinson, 2016), unpredictable micro-rewards stimulate **dopamine** and amplify craving (*wanting*). In a recent study of **620 U.S. gamers**, Enrico Gandolfi and Ilker Soyturk (2026) in the *International Journal of Mental Health and Addiction* found that addictive gaming symptoms correlate not only with play time, but also with **time spent on game-related social media**.",
      "## 2. 'TikTok Brain': How Short Clips Undermine Attention and Memory",
      "Jumping straight from a 20-second GTA 6 clip to a math assignment or textbook creates cognitive friction. Several peer-reviewed studies published in 2025 and 2026 measure this cost on real-world learning.",
      "* **Fragmented attention and memory decline:** In a 2025 study published in *Healthcare* surveying **1,029 university students**, Obada Al-Leimon and colleagues found that half of participants showed moderate-to-high short-form video addiction, linked to **lower GPAs** and **fewer study hours**, with impaired attention partially mediating memory loss.",
      "* **Learning burnout ('TikTok brain'):** In 2026, Yanning Chen and co-authors (*Frontiers in Psychology*, 500 students) demonstrated that short-form video addiction fuels hyper-stimulation seeking ('TikTok brain') and perceived attentional decline, directly driving **academic burnout**.",
      "* **Adolescent vulnerability:** In another 2026 study of **1,719 secondary school students** (Wang et al., *Frontiers in Psychology*), short-form video addiction significantly predicted school burnout, partly through emotional dysregulation.",
      "## 3. What Heavy Gaming Plus Short Videos Cost Sleep and School Skills",
      "![Ocean Drive at night in Miami Beach, the neon Art Deco atmosphere inspiring Vice City in GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "The consequences extend well beyond homework procrastination. When excitement over GTA 6 spills into late-night TikTok binges, two foundations of education suffer: cognitive processing and sleep.",
      "A 2020 study in *Child and Adolescent Psychiatry and Mental Health* by Youssef Farchakh and colleagues examining **566 schoolchildren aged 9 to 13** found that higher video gaming addiction was significantly associated with poorer **episodic memory**, **working memory**, **problem solving**, **clinical attention**, **reading**, and **writing skills**.",
      "Meanwhile, a survey of **1,629 high schoolers** by Li Jiang and Yizoon Yoo (*BMC Psychology*, 2024) reported sleep disturbances in **31.06%** of adolescents, showing that short-form video addiction directly worsens sleep quality (62.4% of the effect) and indirectly harms it via social anxiety (37.6%). And the World Health Organization notes in **ICD-11** that **gaming disorder (6C51)** becomes a clinical concern when loss of control overrides sleep, schooling, and daily life for at least twelve months.",
      "## How to Enjoy Learning a Game Without Falling Into the TikTok Trap",
      "Playing GTA 6 or checking a strategy clip is not harmful by itself. Protecting attention and rest comes down to a few simple boundaries:",
      "* **Separate targeted lookup from endless scrolling:** If you are stuck on a mission, look up one specific guide and close the app immediately instead of drifting into the endless recommendation feed.",
      "* **Keep a pre-sleep screen buffer:** Turning off short-form videos and consoles 45 to 60 minutes before bed protects deep sleep and memory consolidation.",
      "* **Rebuild sustained attention:** Balance gaming sessions with phone-free focus blocks (such as 25-minute study intervals, reading, or physical exercise) so the brain stays comfortable with steady, unhurried learning.",
      "Sources :\n[1] Gandolfi, E. & Soyturk, I. (2026). « Investigating Problematic Gaming Among Current U.S. players: Exploring the Multidimensionality of the Internet Gaming Disorder Scale-Short Form », International Journal of Mental Health and Addiction. DOI : 10.1007/s11469-026-01757-6\n[2] Al-Leimon, O., Pan, W., Jaber, A.-R., Al-Leimon, A., Jaber, A. R., Aljahalin, M. & Dardas, L. A. (2025). « Reels to Remembrance: Attention Partially Mediates the Relationship Between Short-Form Video Addiction and Memory Function Among Youth », Healthcare, 13(3), 252. DOI : 10.3390/healthcare13030252 (PMC11817371)\n[3] Chen, Y., Hu, J., Cheng, L. & Arrasyid, M. I. (2026). « From short-form video addiction to burnout: exploring the role of emotional enhancement (TikTok brain) and perceived video-attributed attentional decline through the I-PACE model », Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1910124\n[4] Wang, Q., Li, H., Li, F., Liu, H., Lan, Z. & Yu, S. (2026). « Short-form video addiction and academic burnout in adolescence: the mediating role of emotional state and the moderating role of grade level », Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1864012\n[5] Farchakh, Y., Haddad, C., Sacre, H., Obeid, S., Salameh, P. & Hallit, S. (2020). « Video gaming addiction and its association with memory, attention and learning skills in Lebanese children », Child and Adolescent Psychiatry and Mental Health, 14(1). DOI : 10.1186/s13034-020-00353-3\n[6] Jiang, L. & Yoo, Y. (2024). « Adolescents’ short-form video addiction and sleep quality: the mediating role of social anxiety », BMC Psychology, 12(1). DOI : 10.1186/s40359-024-01865-9\n[7] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », American Psychologist, 71(8), p. 670-679.\n[8] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory and the Facilitation of Intrinsic Motivation, Social Development, and Well-Being », American Psychologist, 55(1), p. 68-78.\n[9] World Health Organization (2019). ICD-11: Gaming Disorder (6C51)."
    ],
    titre_ht: "GTA 6 : lè aprann jwe a tounen yon adiksyon sou TikTok",
    resume_ht: "Titoryèl rapid, sekrè kache ak videyo k ap pase an bouk : depi GTA 6 sòti, plizyè milyon jèn ap « aprann » jwèt la sou TikTok. Rechèch syantifik yo montre kijan melanj jwèt videyo ak videyo kout sa a kraze atansyon, memwa ak ekilib lekòl.",
    contenu_ht: [
      "Depi lansman mondyal **Grand Theft Auto VI** nan dat 19 novanm 2026 — ak prèske 3,8 milya dola vant depi premye jou a dapre Take-Two — jwèt la pa viv sèlman ak yon manèt nan men. Sou **TikTok**, plizyè milyon videyo kout ap dekòtike chak misyon, chak sekrè Vice City ak chak ti teknik pou avanse pi vit. Pou anpil elèv ak etidyan, gade klip sa yo fè pati fason y ap aprann jwèt la.",
      "Glisman an fèt tou dousman : ou kòmanse chèche yon ti konsèy 30 segonn pou pase yon etap difisil. Yon èdtan apre, algoritm « Pou ou » a kontinye voye aksyon rapid ak defi viral san rete. **Lè anvi aprann yon jwèt rankontre ak algoritm videyo kout yo**, fwontyè ant kiryozite ak adiksyon vin trè mens.",
      "## 1. Aprann pandan w ap jwe : yon bezwen nòmal ki detounen pa bouk TikTok la",
      "![Jwè ki kenbe yon manèt PlayStation 5 DualSense pou lansman GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Sou plan sikolojik, vle konprann ak metrize yon jwèt mond ouvè tankou GTA 6 soti nan bezwen imen ki nòmal. Teyori otodetèminasyon an (Ryan ak Deci, 2000) montre jwèt videyo nourri **otonomi**, **konpetans** ak **lyen sosyal**.",
      "Men pwoblèm nan kòmanse lè aprantisaj aktif la tounen yon konsomasyon pasif san fen sou TikTok. Rechèch sou motivasyon (Berridge ak Robinson, 2016) montre rekonpans enprevizib yo deklanche **dopamine** epi ogmante dezi a (*wanting*). Nan yon etid ki fèt sou **620 jwè** (Gandolfi ak Soyturk, 2026, *International Journal of Mental Health and Addiction*), chèchè yo montre sentòm adiksyon jwèt videyo yo lye tou ak **tan moun pase sou rezo sosyal ki pale de jwèt la**.",
      "## 2. « Sèvo TikTok » : lè videyo kout yo sabote atansyon ak memwa",
      "Sote dirèkteman soti nan yon videyo GTA 6 ki dire 20 segonn pou ale nan devwa lekòl kreye yon chòk pou konsantrasyon. Plizyè etid syantifik 2025–2026 mezire konsekans sa a :",
      "* **Atansyon kase ak bès memwa :** Nan yon etid sou **1 029 etidyan** (*Healthcare*, 2025), Al-Leimon ak kolèg li yo jwenn mwatye jèn yo gen yon nivo modere rive wo nan adiksyon ak videyo kout, sa ki asosye ak **pi ba mwayèn lekòl**, **mwens èdtan etid** ak pèt memwa ki pase pa bès atansyon an.",
      "* **Fatig lekòl (« TikTok brain ») :** Yon etid Chen et al. (2026, *Frontiers in Psychology*, 500 etidyan) montre adiksyon videyo kout la kreye bezwen eksitasyon rapid ki diminye atansyon epi mennen nan **epwizman akademik**.",
      "* **Adolesan yo an premye liy :** Nan yon lòt etid sou **1 719 elèv segondè** (Wang et al., *Frontiers in Psychology*, 2026), adiksyon videyo kout predi dirèkteman fatig lekòl ak dereglaj emosyonèl.",
      "## 3. Sa melanj jwèt eksesif ak TikTok koute nan dòmi ak nan lekòl",
      "![Ocean Drive lannuit nan Miami Beach, anbyans ki enspire Vice City nan GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "Dapre yon etid Farchakh et al. (2020, *Child and Adolescent Psychiatry and Mental Health*) sou **566 elèv ki gen 9 a 13 lane**, yon gwo depandans sou jwèt videyo lye ak pi ba pèfòmans nan **memwa**, **rezolisyon pwoblèm**, **atansyon**, **lekti** ak **ekriti**.",
      "An menm tan, Jiang ak Yoo (*BMC Psychology*, 2024) obsève sou **1 629 elèv lise** ke **31,06 %** gen twoub dòmi ki lye ak adiksyon videyo kout ak enkyetid sosyal. San bon dòmi, sèvo a pa byen anrejistre sa elèv la aprann lajounen. Se poutèt sa **OMS (CIM-11)** rekonèt twoub jwèt videyo a (6C51) lè ekran an pran plas dòmi, lekòl ak relasyon reyèl yo pandan omwen douz mwa.",
      "## Kijan pou w pwofite jwèt la san w pa pran nan pyèj TikTok la ?",
      "* **Chèche sa w bezwen epi fèmen aplikasyon an :** Si w bloke sou yon misyon GTA 6, gade yon sèl gid presi epi fèmen TikTok touswit pou w pa rete nan defilman san fen.",
      "* **Pwoteje dòmi an :** Sispann videyo kout ak konsòl omwen 45 a 60 minit anvan w dòmi.",
      "* **Rebati atansyon long :** Fè sesyon etid oswa lekti san telefòn bò kote w pou ede sèvo a reprann ritm aprantisaj kalm nan.",
      "Sources :\n[1] Gandolfi, E. & Soyturk, I. (2026). International Journal of Mental Health and Addiction. DOI : 10.1007/s11469-026-01757-6\n[2] Al-Leimon, O. et al. (2025). « Reels to Remembrance », Healthcare, 13(3), 252. DOI : 10.3390/healthcare13030252 (PMC11817371)\n[3] Chen, Y. et al. (2026). Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1910124\n[4] Wang, Q. et al. (2026). Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1864012\n[5] Farchakh, Y. et al. (2020). Child and Adolescent Psychiatry and Mental Health, 14(1). DOI : 10.1186/s13034-020-00353-3\n[6] Jiang, L. & Yoo, Y. (2024). BMC Psychology, 12(1). DOI : 10.1186/s40359-024-01865-9\n[7] Berridge, K. C. & Robinson, T. E. (2016). American Psychologist, 71(8), p. 670-679.\n[8] Ryan, R. M. & Deci, E. L. (2000). American Psychologist, 55(1), p. 68-78.\n[9] Organisation mondiale de la santé (2019). CIM-11 : Trouble du jeu vidéo (6C51)."
    ],
    titre_es: "GTA 6: cuando aprender el juego se convierte en una adicción en TikTok",
    resume_es: "Tutoriales exprés, trucos ocultos y clips en bucle: desde el lanzamiento de GTA 6, millones de jóvenes «aprenden» el juego en TikTok. Diversos estudios científicos explican cómo combinar videojuegos y vídeos cortos afecta la dopamina, la atención, la memoria y el rendimiento escolar.",
    contenu_es: [
      "Desde el lanzamiento mundial de **Grand Theft Auto VI** el 19 de noviembre de 2026 — con casi 3.800 millones de dólares en ventas en su primer día según Take-Two — el juego ya no se vive solo con el mando en la mano. En **TikTok**, millones de vídeos cortos analizan cada misión, secreto de Vice City y truco para avanzar más rápido. Para muchos estudiantes, ver estos clips ya forma parte de aprender el juego.",
      "El cambio es sutil: empieza buscando un consejo de 30 segundos y termina una hora después en el desplazamiento infinito del feed «Para ti». **Cuando el deseo de aprender un juego se cruza con el algoritmo de los vídeos cortos**, la línea entre curiosidad y conducta adictiva se vuelve muy fina.",
      "## 1. Aprender jugando: un impulso sano desviado por el bucle de TikTok",
      "![Jugador sosteniendo un mando PlayStation 5 DualSense en el lanzamiento de GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Querer dominar un mundo abierto responde a necesidades psicológicas reales descritas por la teoría de la autodeterminación (Ryan y Deci, 2000): **autonomía**, **competencia** y **vínculo social**.",
      "El riesgo surge cuando el aprendizaje activo pasa a ser consumo pasivo e interminable en TikTok. La neurociencia de la motivación (Berridge y Robinson, 2016) muestra que las recompensas imprevisibles activan la **dopamina** y refuerzan el deseo (*wanting*). Un estudio con **620 jugadores** (Gandolfi y Soyturk, 2026, *International Journal of Mental Health and Addiction*) confirma que los síntomas adictivos del juego también se correlacionan con **el tiempo dedicado a redes sociales sobre videojuegos**.",
      "## 2. «Cerebro TikTok»: cómo los clips cortos sabotean la atención y la memoria",
      "* **Atención fragmentada y pérdida de memoria:** En una investigación con **1.029 estudiantes universitarios** (*Healthcare*, 2025), Al-Leimon et al. hallaron que la mitad mostraba niveles moderados o altos de adicción a vídeos cortos, asociados a **peores calificaciones**, **menos horas de estudio** y menor memoria mediada por la caída de la atención.",
      "* **Agotamiento académico:** Chen et al. (2026, *Frontiers in Psychology*, 500 estudiantes) demostraron que la adicción a los vídeos cortos alimenta el «cerebro TikTok», reduce la atención percibida y conduce al **burnout escolar**.",
      "* **Impacto en adolescentes:** Otro estudio con **1.719 estudiantes de secundaria** (Wang et al., *Frontiers in Psychology*, 2026) confirma que la adicción a los vídeos cortos predice el desgaste académico a través del deterioro emocional.",
      "## 3. Lo que el exceso de juego y vídeos cortos cuesta al aprendizaje y al sueño",
      "![Ocean Drive de noche en Miami Beach, el ambiente neón Art déco que inspira Vice City en GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "En **566 escolares de 9 a 13 años**, Farchakh et al. (2020, *Child and Adolescent Psychiatry and Mental Health*) observaron que la adicción a los videojuegos se asocia con peor **memoria episódica**, **memoria de trabajo**, **resolución de problemas**, **atención**, **lectura** y **escritura**.",
      "Además, en **1.629 adolescentes** (Jiang y Yoo, *BMC Psychology*, 2024), el **31,06 %** presentó trastornos del sueño vinculados a la adicción a los vídeos cortos y a la ansiedad social. Por ello, la **OMS (CIE-11)** define el **trastorno por uso de videojuegos (6C51)** cuando la pérdida de control desplaza de forma sostenida el sueño, los estudios y la vida cotidiana.",
      "## Cómo disfrutar del juego sin caer en la trampa de TikTok",
      "* **Separa la consulta puntual del scroll infinito:** Busca la guía exacta que necesitas y cierra la aplicación de inmediato.",
      "* **Protege el sueño:** Apaga los vídeos cortos y la consola entre 45 y 60 minutos antes de dormir.",
      "* **Entrena la atención sostenida:** Combina el ocio digital con bloques de estudio o lectura sin el teléfono cerca.",
      "Sources :\n[1] Gandolfi, E. & Soyturk, I. (2026). International Journal of Mental Health and Addiction. DOI : 10.1007/s11469-026-01757-6\n[2] Al-Leimon, O. et al. (2025). Healthcare, 13(3), 252. DOI : 10.3390/healthcare13030252 (PMC11817371)\n[3] Chen, Y. et al. (2026). Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1910124\n[4] Wang, Q. et al. (2026). Frontiers in Psychology, 17. DOI : 10.3389/fpsyg.2026.1864012\n[5] Farchakh, Y. et al. (2020). Child and Adolescent Psychiatry and Mental Health, 14(1). DOI : 10.1186/s13034-020-00353-3\n[6] Jiang, L. & Yoo, Y. (2024). BMC Psychology, 12(1). DOI : 10.1186/s40359-024-01865-9\n[7] Berridge, K. C. & Robinson, T. E. (2016). American Psychologist, 71(8), p. 670-679.\n[8] Ryan, R. M. & Deci, E. L. (2000). American Psychologist, 55(1), p. 68-78.\n[9] Organización Mundial de la Salud (2019). CIE-11: Trastorno por uso de videojuegos (6C51)."
    ]
  },
  {
    id: "haiti-depression-reseaux-sociaux",
    urlStatique: "crises-en-haiti-depression-idees-suicidaires-reseaux-sociaux.html",
    aLaUne: false,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-05T10:00:00.000Z",
    dateModif: "2026-12-05T10:00:00.000Z",
    image: "/images/haiti-depression-reseaux.webp",
    imageWidth: 1280,
    imageHeight: 720,
    imageAlt: "Jeune personne assise près d'une fenêtre au crépuscule devant la lumière d'un téléphone portable, illustrant l'isolement psychologique et les appels à l'aide en ligne",
    motsCles: "Haïti, crise, dépression, idées suicidaires, réseaux sociaux, santé mentale, jeunesse haïtienne, ligne 8840, OIM, OMS, soutien psychosocial, Educa-Psy",
    titre: "Crises en Haïti : les posts liés à la dépression et aux idées suicidaires se multiplient sur les réseaux sociaux",
    resume: "Face à l'insécurité chronique, aux déplacements forcés et à la précarité en Haïti, de plus en plus de jeunes et d'adultes expriment leur épuisement moral et des pensées suicidaires sur TikTok, Facebook ou WhatsApp. Que révèle la psychologie sur cette détresse numérique, comment repérer les signaux d'alerte et vers quelles ressources se tourner ?",
    contenu: [
      "Entre fils TikTok nocturnes, statuts WhatsApp énigmatiques et publications d'adieu partagées sur Facebook, une même réalité affleure derrière les écrans : **en Haïti, la souffrance psychologique s'exprime de plus en plus ouvertement sur les réseaux sociaux**. Dans un pays frappé par des crises sécuritaires, économiques et humanitaires prolongées, le téléphone portable devient souvent le seul espace où dire ce que l'on n'ose plus confier autour de soi.",
      "Longtemps minimisés ou réduits à de simples « messages dramatiques », ces contenus traduisent pourtant une vulnérabilité clinique réelle. Selon une étude publiée en 2026 dans *Psychiatry Research* auprès de **1 545 personnes déplacées internes en Haïti** (Cénat et al., 2026), **68,3 %** des participants présentent des symptômes dépressifs cliniquement significatifs et **38,1 %** souffrent de dépression sévère — avec des taux particulièrement élevés chez les femmes (72,9 % contre 61,1 % chez les hommes). Lorsque plus d'1,4 million de personnes ont dû fuir leur domicile, la détresse déborde inévitablement sur l'espace numérique.",
      "## 1. Pourquoi la détresse s'exprime-t-elle autant sur les réseaux sociaux ?",
      "En psychologie clinique, la publication de messages de désespoir en ligne répond souvent à un double mouvement : **chercher une issue à l'isolement** tout en contournant la peur du jugement. Dans une société où la santé mentale reste encore fortement stigmatisée et où les spécialistes sont extrêmement rares, un statut ou une courte vidéo permet d'extérioriser une douleur devenue trop lourde.",
      "Une analyse thématique menée par Aamina Ali et Kerry Gibson (*Crisis*, 2019) sur **210 publications de réseaux sociaux** montre que les messages exprimant des pensées suicidaires renvoient à six expériences précises : le **sentiment de solitude et de déconnexion sociale**, la **stigmatisation**, le sentiment de **ne pas être à la hauteur des attentes**, l'**impuissance** face à une situation bloquée, la **perte de valeur personnelle** et la **maladie psychique non soulagée**.",
      "Ces facteurs résonnent directement avec le quotidien de la jeunesse haïtienne. Les travaux menés en Haïti dans le cadre de l'initiative *Youth As Researchers* de l'**UNESCO** soulignent d'ailleurs le paradoxe des plateformes numériques en période de blocages (*Peyi Lòk*) et d'insécurité : les réseaux aident à garder un lien et à relâcher la pression, mais l'exposition continue aux images de violence et aux mauvaises nouvelles alimente la peur, le sentiment d'impasse et la fatigue mentale.",
      "## 2. Dépression, exposition numérique et risque suicidaire : ce que montre la science",
      "Les études internationales confirment le lien étroit entre la dépression, certains usages des réseaux sociaux et l'apparition d'idées suicidaires :",
      "* **Un facteur de risque majeur :** Une revue systématique et méta-analyse publiée par K. T. Tegegne et ses collègues (*Psychology and Mental Health Care*, 2022) établit que les personnes présentant une dépression ont un risque **4,88 fois plus élevé** d'éprouver des idées suicidaires que les personnes non dépressives.",
      "* **Surcharge émotionnelle et usage compulsif :** Chez **406 étudiants**, une recherche de Fuensanta López Rosales (*Acta de Investigación Psicológica*, 2020) démontre une corrélation directe entre l'usage addictif des réseaux sociaux, la cybervictimisation, les symptômes dépressifs et les pensées suicidaires.",
      "* **Des cris d'alarme souvent invisibles hors ligne :** En 2025, une étude publiée dans *JMIR Formative Research* (Ghanadian, Nejadgholi et Al Osman) sur les discussions liées au suicide sur les réseaux sociaux rappelle que ces messages reflètent fréquemment la convergence de troubles psychiques non pris en charge, de ruptures affectives et d'une **détresse financière aiguë** — tout en soulignant que les populations vulnérables restent sous-représentées dans les dispositifs de prévention.",
      "## 3. Comment réagir face à un post alarmant d'un proche ?",
      "L'Organisation mondiale de la santé (OMS) et l'Association internationale pour la prévention du suicide (IASP, 2023) rappellent une vérité essentielle : **parler avec bienveillance à une personne en souffrance ne donne pas l'idée du suicide — cela brise au contraire le sentiment de solitude** (effet protecteur dit *Papageno*).",
      "Face à une publication inquiétante (message d'adieu, expression d'épuisement extrême, sentiment d'être un fardeau, retrait brutal suivi de phrases définitives), chaque geste compte :",
      "* **Prendre le message au sérieux :** Ne jamais répondre par la moquerie, la banalisation (« tu exagères ») ou la culpabilisation morale.",
      "* **Contacter la personne directement :** Envoyez un message privé simple, appelez-la ou rendez-lui visite pour lui dire : *« J'ai vu ce que tu as partagé, je m'inquiète pour toi et je suis là pour t'écouter. »*",
      "* **Écouter sans juger ni faire la leçon :** Laisser la personne déposer sa douleur sans chercher immédiatement à lui prouver qu'elle « devrait être forte ».",
      "* **Ne pas relayer les contenus choquants :** Partager des vidéos ou des captures d'écran sensationnalistes amplifie la détresse et peut provoquer un effet de contagion chez d'autres personnes fragiles.",
      "## 4. Où trouver une écoute et du soutien en Haïti ?",
      "Même lorsque les structures hospitalières sont sous tension, des dispositifs gratuits et confidentiels existent pour ne pas rester seul face à la crise :",
      "* **Ligne verte gratuite 8840 (OIM Haïti) :** L'Organisation internationale pour les migrations met à disposition le numéro **8840**, accessible gratuitement en Haïti pour offrir une écoute, un premier soutien psychosocial et orienter vers des services médicaux ou psychologiques adaptés.",
      "* **Équipes mobiles et espaces communautaires (MSPP / OPS-OMS) :** En appui au Ministère de la Santé publique et de la Population, des psychologues interviennent dans plusieurs centres de santé et sites d'hébergement pour offrir des premiers secours psychologiques et des groupes de parole.",
      "* **Soutien de proximité :** Confier ce que l'on traverse à un proche de confiance, un enseignant, un conseiller scolaire ou un professionnel de santé constitue déjà une première étape décisive vers l'apaisement.",
      "> Si vous traversez un moment de détresse ou si vous avez des pensées sombres, vous n'êtes pas seul. Demandez de l'aide autour de vous ou appelez gratuitement la ligne d'assistance psychosociale **8840** en Haïti (ou les services d'urgence et de santé mentale de votre pays).",
      "Sources :\n[1] Cénat, J. M. et al. (2026). « Severe depression among Haiti's internally displaced populations: Prevalence and correlates in the context of gang violence », Psychiatry Research.\n[2] Ali, A. & Gibson, K. (2019). « Young People's Reasons for Feeling Suicidal: An Analysis of Posts to a Social Media Suicide Prevention Forum », Crisis. DOI : 10.1027/0227-5910/a000580\n[3] Tegegne, K. T. et al. (2022). « The Association between Depression and Suicidal Ideation: A Systematic Review and Meta-Analysis », Psychology and Mental Health Care. DOI : 10.31579/2637-8892/145\n[4] López Rosales, F. (2020). « Cybervictimization, Depression Suicidal Ideation, and Addictive Behavior toward Social Media », Acta de Investigación Psicológica. DOI : 10.22201/fpsi.20074719e.2020.1.337\n[5] Ghanadian, H., Nejadgholi, I. & Al Osman, H. (2025). « Improving Suicidal Ideation Detection in Social Media Posts: Topic Modeling and Synthetic Data Augmentation Approach », JMIR Formative Research. DOI : 10.2196/63272\n[6] Organisation internationale pour les migrations (OIM Haïti). Ligne verte gratuite 8840 de soutien psychosocial et de santé mentale (MHPSS).\n[7] Organisation panaméricaine de la santé (OPS/OMS) & MSPP Haïti (2025-2026). Interventions de santé mentale et soutien psychosocial auprès des populations déplacées.\n[8] UNESCO — Programme Youth As Researchers (Haïti). Impacts psychosociaux des crises prolongées et usages des médias sociaux chez les jeunes.\n[9] Organisation mondiale de la santé (OMS) & IASP (2023). Preventing suicide: a resource for media professionals."
    ],
    titre_en: "Crises in Haiti: Posts Linked to Depression and Suicidal Ideation Are Surging on Social Media",
    resume_en: "Amid chronic insecurity, forced displacement, and economic hardship in Haiti, more young people and adults are sharing emotional exhaustion and suicidal thoughts on TikTok, Facebook, and WhatsApp. Here is what psychological research reveals, how to spot warning signs, and where to find free support.",
    contenu_en: [
      "From late-night TikTok clips to cryptic WhatsApp statuses and farewell posts on Facebook, one reality is increasingly visible on screens: **across Haiti, psychological distress is spilling onto social media**. In a country enduring overlapping security, economic, and humanitarian crises, a smartphone often becomes the only place people feel able to voice pain they hesitate to share face to face.",
      "Far from being mere online drama, these posts reflect a severe public mental health emergency. A 2026 study published in *Psychiatry Research* surveying **1,545 internally displaced people in Haiti** (Cénat et al., 2026) found that **68.3%** experienced clinically significant depression symptoms and **38.1%** met criteria for severe depression — with higher rates among women (72.9% vs. 61.1% among men). With more than 1.4 million people forced from their homes, psychological suffering inevitably surfaces online.",
      "## 1. Why Does Distress Increasingly Surface on Social Media?",
      "Clinically, posting expressions of hopelessness online often reflects both a search for relief from isolation and a way around social stigma. Where mental health specialists are scarce and talking openly about psychological pain remains taboo, a short post can act as a distress signal.",
      "A thematic analysis by Aamina Ali and Kerry Gibson (*Crisis*, 2019) examining **210 social media posts** identified six core themes behind online expressions of suicidal distress: **loneliness and social disconnection**, **stigma**, **feeling unable to meet expectations**, **helplessness**, **worthlessness**, and **unaddressed mental ill-health**.",
      "These themes echo findings from **UNESCO's Youth As Researchers (YAR)** initiative in Haiti during protracted lockdowns and instability: while young Haitians turn to social media for connection and coping, relentless exposure to violent news and uncertainty simultaneously intensifies anxiety and hopelessness.",
      "## 2. Depression, Digital Overload, and Suicide Risk: What Studies Show",
      "* **A strong clinical link:** A systematic review and meta-analysis by Tegegne et al. (*Psychology and Mental Health Care*, 2022) shows that people living with depression face **4.88 times higher odds** of experiencing suicidal ideation.",
      "* **Compulsive scrolling and vulnerability:** Surveying **406 university students**, López Rosales (*Acta de Investigación Psicológica*, 2020) documented clear links between addictive social media use, cybervictimization, depression, and suicidal ideation.",
      "* **Converging pressures online:** Research by Ghanadian, Nejadgholi, and Al Osman (*JMIR Formative Research*, 2025) highlights how online expressions of suicidal distress frequently stem from untreated mental health struggles combined with relationship strain and **acute financial hardship**, while underserved communities remain underrepresented in formal prevention programs.",
      "## 3. How to Respond When Someone Posts a Warning Sign",
      "The World Health Organization and the International Association for Suicide Prevention (WHO & IASP, 2023) emphasize that **compassionate, direct dialogue does not plant the idea of suicide—instead, listening and sharing paths to recovery protects lives** (the *Papageno* effect).",
      "* **Take every warning seriously:** Never mock, minimize, or lecture someone expressing despair.",
      "* **Reach out privately right away:** Call, text, or check in personally: *'I saw what you shared, I care about you, and I'm here to listen.'*",
      "* **Listen without judgment:** Let the person express what hurts without demanding immediate positivity.",
      "* **Avoid amplifying graphic content:** Sharing distressing clips or screenshots can overwhelm others who are already vulnerable.",
      "## 4. Where to Find Help and Support in Haiti",
      "* **Free IOM Haiti Helpline 8840:** The International Organization for Migration operates the free **8840** toll-free line in Haiti, offering confidential listening, psychological first aid, and referrals to mental health and medical services.",
      "* **MSPP & PAHO/WHO mobile psychosocial teams:** Alongside Haiti's Ministry of Public Health, psychologists provide community consultations and support groups in health facilities and displacement sites.",
      "* **Trusted local support:** Speaking with a trusted relative, teacher, school counselor, or local health provider is an important first step.",
      "> If you are feeling overwhelmed or having thoughts of self-harm, you do not have to carry this alone. Reach out to someone you trust or call the free **8840** psychosocial support line in Haiti (or your local emergency and mental health helpline).",
      "Sources :\n[1] Cénat, J. M. et al. (2026). « Severe depression among Haiti's internally displaced populations: Prevalence and correlates in the context of gang violence », Psychiatry Research.\n[2] Ali, A. & Gibson, K. (2019). « Young People's Reasons for Feeling Suicidal: An Analysis of Posts to a Social Media Suicide Prevention Forum », Crisis. DOI : 10.1027/0227-5910/a000580\n[3] Tegegne, K. T. et al. (2022). « The Association between Depression and Suicidal Ideation: A Systematic Review and Meta-Analysis », Psychology and Mental Health Care. DOI : 10.31579/2637-8892/145\n[4] López Rosales, F. (2020). « Cybervictimization, Depression Suicidal Ideation, and Addictive Behavior toward Social Media », Acta de Investigación Psicológica. DOI : 10.22201/fpsi.20074719e.2020.1.337\n[5] Ghanadian, H., Nejadgholi, I. & Al Osman, H. (2025). « Improving Suicidal Ideation Detection in Social Media Posts: Topic Modeling and Synthetic Data Augmentation Approach », JMIR Formative Research. DOI : 10.2196/63272\n[6] International Organization for Migration (IOM Haiti). Toll-free 8840 MHPSS Helpline.\n[7] Pan American Health Organization (PAHO/WHO) & MSPP Haiti (2025-2026). Mental health and psychosocial support for displaced populations.\n[8] UNESCO — Youth As Researchers (Haiti). Psychosocial impacts of protracted crises and youth social media use.\n[9] World Health Organization (WHO) & IASP (2023). Preventing suicide: a resource for media professionals."
    ],
    titre_ht: "Kriz ann Ayiti : pòs ki lye ak depresyon ak lide swisid ap miltipliye sou rezo sosyal yo",
    resume_ht: "Devan ensekirite, deplasman fòse ak gwo difikilte lavi ann Ayiti, pi plis jèn ak granmoun ap eksprime epwizman mantal ak lide swisid sou TikTok, Facebook oswa WhatsApp. Kisa rechèch sikolojik yo montre, kijan pou n reyaji devan yon siyal alèt ak ki kote pou n jwenn èd gratis ?",
    contenu_ht: [
      "Ant videyo TikTok lannuit, estati WhatsApp ki chaje ak doulè ak mesaj orevwa sou Facebook, yon menm reyalite ap parèt klè sou ekran yo : **ann Ayiti, soufrans sikolojik la ap eksprime pi plis sou rezo sosyal yo**. Nan yon peyi k ap travèse kriz sekirite, ekonomik ak imanitè ki dire lontan, telefòn nan vin souvan sèl espas pou moun di sa yo pa oze di devan moun.",
      "Mesaj sa yo pa senp « teyat sou entènèt ». Nan yon etid ki pibliye an 2026 nan *Psychiatry Research* sou **1 545 moun ki deplase anndan peyi Ayiti** (Cénat et al., 2026), **68,3 %** gen sentòm depresyon ki grav ase pou mande swen epi **38,1 %** ap viv ak depresyon sevè — ak yon pousantaj pi wo lakay medam yo (72,9 % kont 61,1 % lakay mesye yo). Lè plis pase 1,4 milyon moun oblije kite kay yo, detrès la debòde natirèlman sou rezo sosyal yo.",
      "## 1. Poukisa soufrans lan eksprime konsa sou rezo sosyal yo ?",
      "Lè yon moun poste mesaj dezespwa sou entènèt, se souvan pou l eseye soti nan izolasyon san l pa sibi jijman dirèk. Nan yon kontèks kote gen anpil stigmatizasyon ak mank espesyalis nan sante mantal, yon ti tèks oswa videyo tounen yon rèl pou mande sekou.",
      "Yon etid Aamina Ali ak Kerry Gibson (*Crisis*, 2019) ki analize **210 piblikasyon sou rezo sosyal** jwenn sis rezon prensipal dèyè mesaj sa yo : **solitid ak mank lyen sosyal**, **stigmatizasyon**, **santiman echèk**, **enpwisans devan pwoblèm ki bloke**, **pèt valè pèsonèl** ak **soufrans sikolojik ki pa jwenn swen**.",
      "Rechèch **UNESCO (Youth As Researchers)** ann Ayiti montre tou kijan jèn yo sèvi ak rezo sosyal yo pou yo kenbe kontak epi jwenn ti soulajman nan moman kriz, men an menm tan imaj vyolans ak move nouvèl san rete yo ogmante kè sote ak fatig mantal.",
      "## 2. Depresyon, rezo sosyal ak risk swisid : sa syans lan konfime",
      "* **Yon lyen dirèk ak depresyon :** Yon meta-analiz Tegegne et al. (*Psychology and Mental Health Care*, 2022) montre moun ki gen depresyon gen **4,88 fwa plis risk** pou yo gen lide swisid.",
      "* **Konsomasyon san limit :** Nan yon etid sou **406 etidyan**, López Rosales (*Acta de Investigación Psicológica*, 2020) montre itilizasyon adiktif rezo sosyal yo ak entimidasyon sou entènèt lye dirèkteman ak depresyon ak lide swisid.",
      "* **Presyon ekonomik ak emosyonèl :** Etid Ghanadian et al. (*JMIR Formative Research*, 2025) konfime mesaj detrès sou rezo yo reflete souvan melanj soufrans sikolojik, pwoblèm relasyon ak **gwo presyon finansye**.",
      "## 3. Kijan pou w reyaji lè yon pwòch poste yon mesaj ki bay kè sote ?",
      "**OMS ak IASP (2023)** raple ke **koute yon moun ak kè poze epi ankouraje l chèche èd pwoteje lavi** (efè *Papageno*) : pale sou doulè li pa ba l lide swisid, okontrè sa kraze solitid la.",
      "* **Pran mesaj la oserye :** Pa janm pase moun nan nan betiz, ni di l « ou twò fèb ».",
      "* **Kontakte l dirèkteman :** Rele l oswa voye yon mesaj prive pou di l : *« Mwen wè sa w pataje a, mwen gen sousi pou ou e mwen la pou m koute w. »*",
      "* **Koute san jije :** Kite l eksprime lapenn li san w pa fòse l souri touswit.",
      "* **Pa pataje videyo oswa imaj chokan :** Pataje kontni dramatik yo ka fè lòt moun ki frajil santi yo pi mal toujou.",
      "## 4. Ki kote pou w jwenn sipò ak èd ann Ayiti ?",
      "* **Liy vèt gratis 8840 (OIM Ayiti) :** Òganizasyon Entènasyonal pou Migrasyon gen liy gratis **8840** ann Ayiti pou bay premye kout men sikososyal epi oryante moun nan bezwen yo vè swen medikal ak sikolojik.",
      "* **Ekip mobil MSPP ak OPS/OMS :** Sikològ ak travayè sosyal ap entèveni nan sant sante ak sit moun deplase yo pou bay premye sekou sikolojik ak gwoup pawòl.",
      "* **Sipò pwòch ou yo :** Pale ak yon paran, yon zanmi ou fè konfyans, yon pwofesè oswa yon pwofesyonèl sante se yon premye pa enpòtan.",
      "> Si w santi kè w sere anpil oswa w gen lide nwa, ou pa poukont ou. Pale ak yon moun ou fè konfyans oswa rele liy sipò sikososyal gratis **8840** ann Ayiti.",
      "Sources :\n[1] Cénat, J. M. et al. (2026). « Severe depression among Haiti's internally displaced populations: Prevalence and correlates in the context of gang violence », Psychiatry Research.\n[2] Ali, A. & Gibson, K. (2019). « Young People's Reasons for Feeling Suicidal: An Analysis of Posts to a Social Media Suicide Prevention Forum », Crisis. DOI : 10.1027/0227-5910/a000580\n[3] Tegegne, K. T. et al. (2022). « The Association between Depression and Suicidal Ideation: A Systematic Review and Meta-Analysis », Psychology and Mental Health Care. DOI : 10.31579/2637-8892/145\n[4] López Rosales, F. (2020). « Cybervictimization, Depression Suicidal Ideation, and Addictive Behavior toward Social Media », Acta de Investigación Psicológica. DOI : 10.22201/fpsi.20074719e.2020.1.337\n[5] Ghanadian, H., Nejadgholi, I. & Al Osman, H. (2025). « Improving Suicidal Ideation Detection in Social Media Posts: Topic Modeling and Synthetic Data Augmentation Approach », JMIR Formative Research. DOI : 10.2196/63272\n[6] Organisation internationale pour les migrations (OIM Haïti). Ligne verte gratuite 8840 (MHPSS).\n[7] OPS/OMS & MSPP Haïti (2025-2026). Soutien psychosocial aux populations déplacées.\n[8] UNESCO — Youth As Researchers (Haïti).\n[9] OMS & IASP (2023). Preventing suicide: a resource for media professionals."
    ],
    titre_es: "Crisis en Haití: se multiplican en las redes sociales las publicaciones sobre depresión e ideas suicidas",
    resume_es: "Ante la inseguridad crónica, el desplazamiento forzado y la precariedad en Haití, cada vez más jóvenes y adultos expresan agotamiento emocional e ideas suicidas en TikTok, Facebook o WhatsApp. ¿Qué muestra la psicología, cómo detectar señales de alerta y dónde encontrar apoyo gratuito?",
    contenu_es: [
      "Entre vídeos nocturnos en TikTok, estados enigmáticos en WhatsApp y mensajes de despedida en Facebook, una realidad se vuelve cada vez más visible en las pantallas: **en Haití, el sufrimiento psicológico se expresa cada vez más en las redes sociales**. En medio de crisis de seguridad, económicas y humanitarias prolongadas, el teléfono suele convertirse en el único espacio para decir lo que cuesta expresar cara a cara.",
      "Un estudio publicado en 2026 en *Psychiatry Research* con **1.545 personas desplazadas internas en Haití** (Cénat et al., 2026) reveló que el **68,3 %** presentaba síntomas depresivos clínicamente significativos y el **38,1 %** depresión severa, con tasas mayores en mujeres (72,9 % frente a 61,1 % en hombres). Con más de 1,4 millones de personas desplazadas, el malestar desborda hacia el entorno digital.",
      "## 1. ¿Por qué el malestar se vuelca tanto en las redes sociales?",
      "El análisis temático de Aamina Ali y Kerry Gibson (*Crisis*, 2019) sobre **210 publicaciones en redes sociales** identificó seis motivos principales detrás de los mensajes sobre ideas suicidas: **soledad y desconexión social**, **estigma**, **sensación de fracaso frente a las expectativas**, **impotencia**, **baja autoestima** y **malestar mental sin atención**.",
      "Asimismo, el proyecto **Youth As Researchers (UNESCO)** en Haití observó que las plataformas digitales permiten a los jóvenes mantener vínculos durante las crisis, pero la exposición continua a noticias violentas e incertidumbre agrava la ansiedad.",
      "## 2. Depresión, redes sociales y riesgo suicida según la ciencia",
      "* **Mayor riesgo con depresión:** El metaanálisis de Tegegne et al. (*Psychology and Mental Health Care*, 2022) indica que las personas con depresión tienen **4,88 veces más probabilidades** de presentar ideación suicida.",
      "* **Uso adictivo y cibervictimización:** En **406 estudiantes**, López Rosales (*Acta de Investigación Psicológica*, 2020) documentó la relación directa entre uso adictivo de redes sociales, cibervictimización, depresión e ideación suicida.",
      "* **Presiones convergentes:** Ghanadian et al. (*JMIR Formative Research*, 2025) muestran que estas publicaciones suelen reflejar la suma de trastornos no tratados, conflictos relacionales y **dificultades económicas agudas**.",
      "## 3. Cómo actuar ante una publicación alarmante",
      "La **OMS y la IASP (2023)** destacan que **escuchar con empatía y orientar hacia la ayuda protege vidas** (efecto *Papageno*):",
      "* **Toma el mensaje en serio:** No minimices ni juzgues el dolor ajeno.",
      "* **Contacta directamente:** Llama o escribe en privado: *«Vi lo que publicaste, me importas y estoy aquí para escucharte».*",
      "* **Escucha sin sermones y evita difundir contenido sensible:** No compartas vídeos ni capturas impactantes que puedan afectar a otras personas vulnerables.",
      "## 4. Dónde encontrar apoyo en Haití",
      "* **Línea gratuita 8840 (OIM Haití):** La Organización Internacional para las Migraciones ofrece atención gratuita, primeros auxilios psicológicos y derivación médica y psicológica.",
      "* **Equipos móviles del MSPP y OPS/OMS:** Psicólogos brindan atención comunitaria y grupos de apoyo en centros de salud y sitios de personas desplazadas.",
      "* **Red cercana:** Hablar con un familiar de confianza, docente o profesional de salud es un paso clave.",
      "> Si atraviesas un momento de gran sufrimiento o tienes pensamientos de hacerte daño, no estás solo. Busca apoyo cercano o llama gratuitamente a la línea **8840** en Haití (o al servicio de ayuda de tu país).",
      "Sources :\n[1] Cénat, J. M. et al. (2026). « Severe depression among Haiti's internally displaced populations: Prevalence and correlates in the context of gang violence », Psychiatry Research.\n[2] Ali, A. & Gibson, K. (2019). « Young People's Reasons for Feeling Suicidal: An Analysis of Posts to a Social Media Suicide Prevention Forum », Crisis. DOI : 10.1027/0227-5910/a000580\n[3] Tegegne, K. T. et al. (2022). « The Association between Depression and Suicidal Ideation: A Systematic Review and Meta-Analysis », Psychology and Mental Health Care. DOI : 10.31579/2637-8892/145\n[4] López Rosales, F. (2020). « Cybervictimization, Depression Suicidal Ideation, and Addictive Behavior toward Social Media », Acta de Investigación Psicológica. DOI : 10.22201/fpsi.20074719e.2020.1.337\n[5] Ghanadian, H., Nejadgholi, I. & Al Osman, H. (2025). « Improving Suicidal Ideation Detection in Social Media Posts: Topic Modeling and Synthetic Data Augmentation Approach », JMIR Formative Research. DOI : 10.2196/63272\n[6] Organización Internacional para las Migraciones (OIM Haití). Línea gratuita 8840 (MHPSS).\n[7] OPS/OMS & MSPP Haití (2025-2026). Apoyo psicosocial a poblaciones desplazadas.\n[8] UNESCO — Youth As Researchers (Haití).\n[9] OMS & IASP (2023). Preventing suicide: a resource for media professionals."
    ]
  },
  {
    id: "haiti-medecins-psychologues",
    urlStatique: "haiti-medecins-et-psychologues-penurie-critique.html",
    aLaUne: false,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-04T12:00:00.000Z",
    dateModif: "2026-12-04T12:00:00.000Z",
    image: "/images/haiti-medecins-psychologues.webp",
    imageWidth: 1280,
    imageHeight: 720,
    imageAlt: "Une professionnelle de santé haïtienne prenant des notes à son bureau près d'une fenêtre à jalousies en bois, un stéthoscope posé à côté de son carnet",
    motsCles: "Haïti, médecins, psychologues, Banque mondiale, OMS, OPS, pénurie soignants, santé mentale, fuite des cerveaux, formation médicale, Educa-Psy",
    titre: "Haïti : le pays compte 0,3 médecin pour 1 000 habitants et 1 à 2 psychologues pour 100 000",
    resume: "Selon les données de la Banque mondiale et de l'OMS, Haïti ne dispose que d'environ 0,3 médecin pour 1 000 habitants — soit 1 médecin pour plus de 3 300 personnes — et de 1 à 2 psychologues pour 100 000 habitants. Entre départs de soignants et fermetures d'hôpitaux, le manque de personnel menace autant la santé physique que la santé mentale.",
    contenu: [
      "En Haïti, trouver un médecin ou consulter un psychologue relève souvent du parcours du combattant. Selon les données de la **Banque mondiale** compilées à partir des statistiques de l'Organisation mondiale de la santé (OMS), le pays ne compte qu'environ **0,3 médecin pour 1 000 habitants** — soit approximativement **3 médecins pour 10 000 habitants**, ou **1 seul médecin pour plus de 3 300 personnes** (et jusqu'à 0,23 pour 1 000 selon les séries antérieures).",
      "Du côté de la santé mentale, le déficit est encore plus vertigineux : on recense seulement environ **1 à 2 psychologues pour 100 000 habitants** à l'échelle nationale. Derrière ces ratios statistiques se cache une réalité humaine critique pour plus de 11 millions d'Haïtiens confrontés à des besoins sanitaires et psychologiques sans précédent.",
      "## 1. Un système de santé très loin des seuils internationaux",
      "Pour mesurer l'ampleur de cet écart, l'Organisation mondiale de la santé estime qu'un pays a besoin d'au moins **44,5 professionnels de santé** (médecins, personnel infirmier et sages-femmes) pour **10 000 habitants** afin d'assurer la couverture sanitaire universelle. Or, les données régionales de l'**Organisation panaméricaine de la santé (OPS/OMS)** situent Haïti autour de **6,38 travailleurs de santé pour 10 000 habitants**, l'un des ratios les plus bas de toute la région des Amériques.",
      "Concrètement, cette pénurie signifie que des milliers de familles vivant dans les départements ruraux ou les quartiers populaires doivent parcourir de longues distances ou attendre des jours entiers avant d'obtenir une consultation médicale de base, un suivi maternel ou la prise en charge d'une urgence.",
      "## 2. Santé mentale : 1 à 2 psychologues pour 100 000 habitants",
      "Les troubles psychologiques (anxiété, dépression sévère, stress post-traumatique) explosent pourtant sous le poids de l'insécurité et des déplacements forcés. Mais les données de l'Instrument d'évaluation pour les systèmes de santé mentale de l'OMS (**IESM-OMS**) illustrent l'étroitesse extrême de l'offre de soins :",
      "* **Environ 1 à 2 psychologues pour 100 000 habitants :** L'évaluation nationale recensait près de **194 psychologues** pour l'ensemble du pays — un chiffre très largement insuffisant face à la demande, malgré la mobilisation d'acteurs locaux comme l'Association Haïtienne de Psychologie (**AHPsy**).",
      "* **Moins de 0,3 psychiatre pour 100 000 habitants :** Le pays ne comptait qu'environ **27 médecins-psychiatres** (environ 0,28 pour 100 000 habitants), concentrés pour l'essentiel dans la région métropolitaine de Port-au-Prince.",
      "* **Une pression accrue sur les équipes de terrain :** Pour combler ce vide, le Ministère de la Santé publique et de la Population (MSPP), appuyé par l'OPS/OMS et des ONG, déploie des équipes mobiles de psychologues et de travailleurs sociaux dans les centres de santé et les sites de personnes déplacées.",
      "## 3. Insécurité, fermetures d'hôpitaux et fuite des compétences",
      "La crise multidimensionnelle aggravée depuis 2024 a fragilisé un personnel déjà en sous-effectif. D'après les bilans des Nations unies et de l'**UNICEF**, environ **40 % des professionnels de santé** ont quitté Haïti ou dû abandonner leur poste en raison des menaces, des enlèvements et de la paralysie des axes routiers.",
      "Parallèlement, les rapports de l'OPS/OMS et du **Comité international de la Croix-Rouge (CICR)** montrent qu'entre **40 % et plus de 70 % des établissements de santé** dans les zones les plus touchées ont été contraints de fermer ou de réduire fortement leurs activités, doublant ou triplant la charge des rares hôpitaux restés ouverts comme l'Hôpital Universitaire de La Paix.",
      "## 4. Former, protéger et retenir la relève médicale et psychologique",
      "Ce déficit critique pose aussi un défi majeur d'éducation et de formation universitaire. Lorsque des facultés de médecine et de sciences humaines sont perturbées ou délocalisées par l'insécurité, c'est toute la relève des futurs médecins, infirmières et psychologues haïtiens qui est menacée.",
      "* **Sécuriser les lieux de formation et de soins :** Protéger les hôpitaux universitaires, les cliniques communautaires et les campus reste la condition première pour permettre aux soignants d'exercer et d'enseigner.",
      "* **Décentraliser la santé mentale :** Renforcer les programmes de premier soutien psychologique communautaire et intégrer la santé mentale dans les soins de santé primaires partout dans les provinces.",
      "* **Soutenir les jeunes diplômés :** Offrir des bourses, des conditions de travail dignes et un accompagnement psychologique aux soignants en première ligne afin de freiner l'exil des compétences.",
      "Sources :\n[1] Banque mondiale / OMS — Indicateurs du développement dans le monde : Médecins (pour 1 000 habitants) — Haïti (environ 0,23 à 0,3 médecin pour 1 000 habitants).\n[2] Organisation panaméricaine de la santé (OPS/OMS) — The Health Workforce in the Americas / Seuil OMS de 44,5 professionnels de santé pour 10 000 habitants et densité en Haïti (6,38 pour 10 000).\n[3] Organisation mondiale de la santé (OMS) — IESM-OMS / Atlas de la santé mentale — Haïti (environ 194 psychologues, soit 1 à 2 pour 100 000 habitants, et 27 psychiatres).\n[4] Nations unies & UNICEF (2024-2026) — Rapports humanitaires sur Haïti : départ d'environ 40 % des professionnels de santé.\n[5] OPS/OMS, CICR & MSPP Haïti (2024-2026) — Fermetures d'établissements de santé et déploiement d'équipes mobiles de soutien psychosocial."
    ],
    titre_en: "Haiti: Just 0.3 Physicians per 1,000 People and 1 to 2 Psychologists per 100,000",
    resume_en: "According to World Bank and WHO data, Haiti has roughly 0.3 physicians per 1,000 people—equivalent to one doctor for over 3,300 residents—and only 1 to 2 psychologists per 100,000 inhabitants. Brain drain and hospital closures are deepening both the medical and mental health crisis.",
    contenu_en: [
      "In Haiti, seeing a doctor or consulting a psychologist has become an extraordinary challenge. According to **World Bank** data drawn from World Health Organization (WHO) statistics, the country counts roughly **0.3 physicians per 1,000 people** — about **3 doctors per 10,000 residents**, or **1 doctor for more than 3,300 people** (and as low as 0.23 per 1,000 in earlier series).",
      "In mental health, the gap is even starker: Haiti has only about **1 to 2 psychologists per 100,000 inhabitants** nationwide. Behind these ratios lies a daily emergency for over 11 million Haitians facing rising medical and psychological trauma.",
      "## 1. Far Below International Health Workforce Thresholds",
      "The WHO estimates a minimum benchmark of **44.5 health workers** (physicians, nurses, and midwives) per **10,000 population** to achieve universal health coverage. Regional data from the **Pan American Health Organization (PAHO/WHO)** place Haiti around **6.38 health workers per 10,000 people**—one of the lowest ratios in the Americas.",
      "## 2. Mental Health: 1 to 2 Psychologists per 100,000 Residents",
      "Even as anxiety, depression, and trauma surge under chronic insecurity and mass displacement, specialized care remains severely constrained:",
      "* **About 1 to 2 psychologists per 100,000 inhabitants:** WHO mental health system assessments (**WHO-AIMS**) counted roughly **194 psychologists** nationwide, far short of population needs despite grassroots efforts by associations such as the Haitian Psychological Association (**AHPsy**).",
      "* **Fewer than 0.3 psychiatrists per 100,000 inhabitants:** Only around **27 psychiatrists** (~0.28 per 100,000) were recorded, concentrated overwhelmingly in Port-au-Prince.",
      "* **Mobile community teams:** To bridge the gap, Haiti's Ministry of Public Health (MSPP), backed by PAHO/WHO, deploys mobile psychologists and social workers to clinics and displacement sites.",
      "## 3. Insecurity, Hospital Closures, and Brain Drain",
      "According to **UN and UNICEF** assessments, roughly **40% of healthcare providers** have left Haiti or been forced from their posts due to armed violence and kidnappings. Meanwhile, **PAHO/WHO and ICRC** reports indicate that **40% to over 70% of health facilities** in hard-hit areas have shut down or curtailed services, overwhelming remaining hospitals such as Hôpital Universitaire de La Paix.",
      "## 4. Training and Retaining the Next Generation",
      "Disruptions to medical and psychology faculties threaten Haiti's long-term recovery. Protecting teaching hospitals, decentralizing primary psychological care, and supporting young graduates with safe working conditions are essential to rebuild the nation's health workforce.",
      "Sources :\n[1] World Bank / WHO — World Development Indicators: Physicians (per 1,000 people) — Haiti (approx. 0.23 to 0.3 physicians per 1,000 people).\n[2] Pan American Health Organization (PAHO/WHO) — The Health Workforce in the Americas (WHO 44.5 threshold vs. Haiti's 6.38 per 10,000).\n[3] World Health Organization (WHO) — WHO-AIMS / Mental Health Atlas — Haiti (~194 psychologists, or 1 to 2 per 100,000 inhabitants, and ~27 psychiatrists).\n[4] United Nations & UNICEF (2024-2026) — Humanitarian updates on Haiti health workforce exodus (~40% of providers displaced or departed).\n[5] PAHO/WHO, ICRC & MSPP Haiti (2024-2026) — Health facility closures and mobile psychosocial support."
    ],
    titre_ht: "Ayiti : peyi a gen sèlman 0,3 doktè pou 1 000 abitan ak 1 a 2 sikològ pou 100 000 moun",
    resume_ht: "Dapre done Bank Mondyal ak OMS yo, Ayiti gen anviwon 0,3 doktè pou chak 1 000 abitan — sa vle di 1 doktè pou plis pase 3 300 moun — ak sèlman 1 a 2 sikològ pou 100 000 abitan. Ensekirite a ak egzòd pwofesyonèl sante yo ap agrave kriz la.",
    contenu_ht: [
      "Ann Ayiti, jwenn yon doktè oswa wè yon sikològ vin tounen yon gwo defi. Dapre done **Bank Mondyal** ki baze sou estatistik Òganizasyon Mondyal Lasante (OMS), peyi a konte anviwon **0,3 doktè pou chak 1 000 abitan** — swa anviwon **3 doktè pou 10 000 moun**, oswa **1 sèl doktè pou plis pase 3 300 abitan** (e jis 0,23 pou 1 000 nan kèk seri anvan yo).",
      "Nan domèn sante mantal la, mank lan pi grav toujou : gen sèlman anviwon **1 a 2 sikològ pou chak 100 000 abitan** nan tout peyi a.",
      "## 1. Lwen nòm entènasyonal yo",
      "OMS estime yon peyi bezwen omwen **44,5 pwofesyonèl sante** (doktè, enfimyè, fanmsaj) pou **10 000 abitan** pou garanti swen pou tout moun. Dapre **OPS/OMS**, Ayiti nan anviwon **6,38 travayè sante pou 10 000 abitan**, youn nan nivo ki pi ba nan tout kontinan Amerik la.",
      "## 2. Sante mantal : 1 a 2 sikològ pou 100 000 abitan",
      "* **Anviwon 1 a 2 sikològ pou 100 000 moun :** Rapò **IESM-OMS** la te konte anviwon **194 sikològ** pou tout peyi a, malgre gwo efò asosyasyon lokal yo tankou Asosyasyon Ayisyèn Sikoloji (**AHPsy**).",
      "* **Mwens pase 0,3 sikyat pou 100 000 moun :** Te gen sèlman anviwon **27 doktè-sikyat** (~0,28 pou 100 000 abitan), prèske tout nan zòn Pòtoprens.",
      "* **Ekip mobil sou teren an :** MSPP ak OPS/OMS ap voye sikològ nan sant sante ak sit moun deplase yo pou bay premye sekou sikolojik.",
      "## 3. Fèmti lopital ak depa pwofesyonèl yo",
      "Dapre **Nasyon Zini ak UNICEF**, anviwon **40 % pwofesyonèl sante** kite peyi a oswa kite pòs yo akoz ensekirite ak kidnaping. Dapre **OPS/OMS ak CICR**, ant **40 % ak plis pase 70 % sant sante** nan zòn ki pi frape yo te oblije fèmen oswa diminye sèvis yo.",
      "## 4. Fòme ak pwoteje nouvo jenerasyon an",
      "Lè fakilte medsin ak syans imèn yo sibi blokaj, se avni swen sante ann Ayiti ki an danje. Pwoteje lopital inivèsitè yo, desantralize sante mantal nan pwovens yo ak sipòte jèn gradye yo esansyèl pou rekonstwi sistèm nan.",
      "Sources :\n[1] Banque mondiale / OMS — Indicateurs : Médecins (pour 1 000 habitants) — Haïti (0,23 à 0,3 médecin pour 1 000 habitants).\n[2] OPS/OMS — The Health Workforce in the Americas (seuil 44,5 vs 6,38 pour 10 000 en Haïti).\n[3] OMS — IESM-OMS / Atlas de la santé mentale — Haïti (~194 psychologues et ~27 psychiatres).\n[4] Nations unies & UNICEF (2024-2026) — Départ d'environ 40 % des professionnels de santé.\n[5] OPS/OMS, CICR & MSPP Haïti (2024-2026)."
    ],
    titre_es: "Haití: el país cuenta con 0,3 médicos por cada 1.000 habitantes y de 1 a 2 psicólogos por cada 100.000",
    resume_es: "Según datos del Banco Mundial y la OMS, Haití dispone de apenas unos 0,3 médicos por cada 1.000 habitantes —un médico por más de 3.300 personas— y de 1 a 2 psicólogos por cada 100.000 habitantes. La fuga de profesionales y el cierre de hospitales agravan la crisis sanitaria y psicológica.",
    contenu_es: [
      "En Haití, acceder a un médico o consultar a un psicólogo supone un reto cotidiano enorme. Según datos del **Banco Mundial** basados en estadísticas de la OMS, el país cuenta con aproximadamente **0,3 médicos por cada 1.000 habitantes** —unos **3 médicos por cada 10.000 personas**, o **1 médico por más de 3.300 habitantes** (y hasta 0,23 por 1.000 en series previas).",
      "En salud mental la brecha es aún mayor: se registran apenas entre **1 y 2 psicólogos por cada 100.000 habitantes** en todo el país.",
      "## 1. Muy por debajo de los estándares internacionales",
      "La OMS fija un umbral mínimo de **44,5 trabajadores de la salud** por cada **10.000 habitantes** para avanzar hacia la cobertura sanitaria universal. Según datos regionales de la **OPS/OMS**, Haití se sitúa en torno a **6,38 trabajadores sanitarios por cada 10.000 habitantes**, una de las densidades más bajas de América.",
      "## 2. Salud mental: 1 a 2 psicólogos por cada 100.000 habitantes",
      "* **De 1 a 2 psicólogos por cada 100.000 habitantes:** El instrumento **IESM-OMS** contabilizó cerca de **194 psicólogos** en todo el país, pese al trabajo de entidades como la Asociación Haitiana de Psicología (**AHPsy**).",
      "* **Menos de 0,3 psiquiatras por cada 100.000 habitantes:** Se registraron unos **27 psiquiatras** (~0,28 por 100.000), concentrados casi por completo en Puerto Príncipe.",
      "* **Equipos móviles:** El MSPP, con apoyo de la OPS/OMS, despliega psicólogos y trabajadores sociales en clínicas y campamentos de personas desplazadas.",
      "## 3. Inseguridad, cierre de centros y emigración sanitaria",
      "Según la **ONU y UNICEF**, cerca del **40 % de los profesionales sanitarios** han salido del país o dejado sus puestos por la violencia armada. Asimismo, la **OPS/OMS y el CICR** reportan cierres o recortes en entre el **40 % y más del 70 %** de los centros de salud en las zonas más afectadas.",
      "## 4. Proteger la formación médica y psicológica",
      "Garantizar la seguridad de facultades y hospitales docentes, descentralizar la atención primaria en salud mental y respaldar a los jóvenes profesionales resulta vital para reconstruir la capacidad sanitaria de Haití.",
      "Sources :\n[1] Banco Mundial / OMS — Médicos por cada 1.000 habitantes en Haití (aprox. 0,23 a 0,3).\n[2] OPS/OMS — Personal de salud en las Américas (umbral de 44,5 frente a 6,38 por 10.000 en Haití).\n[3] OMS — IESM-OMS / Atlas de Salud Mental — Haití (~194 psicólogos y ~27 psiquiatras).\n[4] Naciones Unidas y UNICEF (2024-2026) — Salida de cerca del 40 % del personal sanitario.\n[5] OPS/OMS, CICR y MSPP Haití (2024-2026)."
    ]
  },
  {
    id: "chine-ia-6-ans",
    urlStatique: "l-intelligence-artificielle-s-apprend-des-l-age-de-6-ans-en-chine.html",
    aLaUne: false,
    categorie: "Éducation",
    auteur: "Stanley Mazile",
    date: "2026-12-05T15:00:00.000Z",
    dateModif: "2026-12-05T15:00:00.000Z",
    image: "/images/chine-ia-ecole-primaire.webp",
    imageWidth: 1280,
    imageHeight: 720,
    imageAlt: "Élèves chinois d'environ 6 ans en classe primaire découvrant l'intelligence artificielle avec une tablette éducative et un robot pédagogique, guidés par leur enseignante",
    motsCles: "intelligence artificielle, Chine, Pékin, école primaire, 6 ans, Ministère de l'Éducation, éducation numérique, IA générative, UNESCO, esprit critique, Educa-Psy",
    titre: "L'intelligence artificielle s'apprend dès l'âge de 6 ans en Chine",
    resume: "Depuis la rentrée de septembre 2025 à Pékin, plus de 1 400 écoles primaires et secondaires doivent dispenser au moins huit heures de cours d'intelligence artificielle par an, dès la première année du primaire (6 ans). Mais derrière cette généralisation programmée pour 2030, la Chine pose aussi des garde-fous stricts contre l'usage autonome des robots conversationnels par les plus jeunes.",
    contenu: [
      "En Chine, apprendre à comprendre l'intelligence artificielle commence désormais au même âge que l'apprentissage de la lecture. Impulsée par le **ministère chinois de l'Éducation (MOE)** dès novembre 2024 et concrétisée à grande échelle par la **Commission municipale de l'éducation de Pékin** à la rentrée de septembre 2025, la réforme impose aux plus de **1 400 écoles primaires et secondaires** de la capitale — soit environ **1,83 million d'élèves** — d'intégrer **au moins huit heures de cours d'IA par année scolaire**, dès l'entrée en première année du primaire, vers **6 ans**.",
      "L'ambition dépasse largement Pékin : selon la feuille de route officielle du ministère de l'Éducation publiée sur les portails gouvernementaux chinois, l'objectif est de rendre l'éducation générale à l'intelligence artificielle **quasiment universelle dans toutes les écoles primaires et secondaires du pays d'ici 2030**. Une transformation pédagogique majeure qui soulève autant d'enthousiasme technologique que de questions psychologiques et éducatives.",
      "## 1. Un programme progressif dès 6 ans : découvrir avant de programmer",
      "Contrairement à une idée reçue, les cours d'IA destinés aux enfants de six ans ne consistent pas à écrire des lignes de code complexes ni à déléguer leurs exercices à un assistant conversationnel. Les directives nationales publiées en mai 2025 (*Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools*) découpent l'apprentissage en trois paliers adaptés au développement cognitif de l'élève :",
      "* **À l'école primaire (dès 6 ans) :** Priorité aux **cours expérientiels et ludiques**. Les plus jeunes observent comment une machine reconnaît une image ou une voix, classent des objets et comprennent par des activités concrètes qu'un algorithme suit des règles et des données — et non une « conscience » humaine.",
      "* **Au collège :** Place aux **cours cognitifs et logiques**. Les élèves analysent le fonctionnement de l'apprentissage automatique (*machine learning*), apprennent à croiser des sources et développent leur esprit critique face aux biais et à la désinformation.",
      "* **Au lycée :** Passage à la **pratique avancée et à l'innovation**, avec la conception de projets interdisciplinaires, la modélisation algorithmique et l'évaluation éthique de systèmes d'IA appliqués à des problèmes réels.",
      "## 2. Des garde-fous stricts contre la « paresse cognitive »",
      "Fait marquant souvent occulté dans les débats rapides sur les réseaux sociaux : au moment même où Pékin rendait l'initiation à l'IA obligatoire dès 6 ans, le ministère chinois de l'Éducation publiait en mai 2025 un second texte de cadrage — le *Guide d'utilisation de l'intelligence artificielle générative par les élèves du primaire et du secondaire*.",
      "Ce document **interdit explicitement aux élèves du primaire d'utiliser seuls des outils d'IA générative ouverts** pour réaliser leurs devoirs, rédiger des textes ou produire des travaux évalués. Les autorités éducatives ciblent un risque bien identifié par la psychologie cognitive : la **sous-traitance cognitive** (*cognitive offloading*), c'est-à-dire la tentation de laisser la machine réfléchir à la place de l'enfant au moment précis où son cerveau construit sa mémoire de travail, son langage et son autonomie intellectuelle. Le guide rappelle également que les enseignants ne doivent jamais remplacer leur rôle pédagogique ni l'interaction humaine par des outils automatisés.",
      "## 3. Ce que disent les recherches en éducation et l'UNESCO sur l'initiation précoce",
      "L'initiative chinoise rejoint une préoccupation mondiale formalisée par l'**UNESCO** dans son *Référentiel de compétences en IA pour les élèves* (publié en août 2024). L'organisation onusienne recommande d'initier les élèves dès l'école primaire à la littératie numérique et à l'IA autour de quatre piliers indissociables : **une posture centrée sur l'humain**, l'**éthique de l'IA** (vie privée, équité, responsabilité), la **compréhension technique de base** et la **conception créative**.",
      "Sur le plan psychopédagogique, les spécialistes soulignent une distinction essentielle pour les parents et les enseignants :",
      "* **Expliquer la machine protège l'enfant :** Comprendre dès 6–8 ans qu'un robot ou un écran ne ressent pas d'émotions et peut commettre des erreurs aide l'enfant à ne pas anthropomorphiser les agents numériques et renforce son discernement.",
      "* **Préserver les apprentissages fondamentaux :** Entre 6 et 11 ans, la manipulation physique, le jeu libre, la lecture sur papier et les échanges en face à face restent irremplaçables pour le développement attentionnel et socio-émotionnel. C'est pourquoi ces 8 heures annuelles à Pékin peuvent être intégrées aux cours de sciences ou de technologies de l'information, sans chasser les disciplines de base.",
      "## Un miroir pour les systèmes éducatifs du monde entier",
      "Au-delà de la compétition technologique entre grandes puissances, l'expérience chinoise pose une question universelle à chaque école : **comment préparer les enfants d'aujourd'hui à vivre dans un monde saturé d'algorithmes sans fragiliser leur capacité à penser par eux-mêmes ?** Démystifier tôt le fonctionnement des machines tout en encadrant strictement l'usage des générateurs de réponses apparaît aujourd'hui comme l'un des équilibres les plus décisifs de l'éducation contemporaine.",
      "Sources :\n[1] Ministère de l'Éducation de la République populaire de Chine (MOE, novembre 2024). « Notice on Strengthening Artificial Intelligence Education in Primary and Secondary Schools » — Objectif de généralisation nationale à l'horizon 2030. http://www.moe.gov.cn/\n[2] Conseil des affaires d'État de la République populaire de Chine (www.gov.cn / SCIO, 2025). « Beijing launches comprehensive AI courses for primary, secondary schools » — Obligation d'au moins 8 heures par an à partir de septembre 2025 dans plus de 1 400 écoles.\n[3] China Daily (mars & mai 2025). « Beijing schools to introduce mandatory AI education from autumn semester » (environ 1,83 million d'élèves concernés dès la première année du primaire).\n[4] Ministère de l'Éducation de Chine (MOE, mai 2025). « Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools (2025 Edition) » & « Guide to Using Generative Artificial Intelligence by Primary and Secondary School Students (2025 Edition) ».\n[5] UNESCO (août 2024). « AI competency framework for students » — Quatre dimensions centrées sur l'humain et l'éthique dès le primaire. https://www.unesco.org/en/articles/ai-competency-framework-students"
    ],
    titre_en: "In China, Children Start Learning Artificial Intelligence at Age 6",
    resume_en: "Starting in September 2025, more than 1,400 primary and secondary schools in Beijing are required to teach at least eight hours of artificial intelligence per year from first grade (age 6). Yet alongside this push toward nationwide AI literacy by 2030, China has imposed strict guardrails barring primary pupils from using generative AI independently.",
    contenu_en: [
      "In China, learning how artificial intelligence works now begins at the same age as learning to read. Backed by China's **Ministry of Education (MOE)** in a November 2024 directive and rolled out across the capital by the **Beijing Municipal Education Commission** in September 2025, the policy requires more than **1,400 primary and secondary schools** in Beijing — serving roughly **1.83 million students** — to deliver **at least eight class hours of AI instruction per academic year**, starting in **first grade (around age 6)**.",
      "The scope goes well beyond the capital: according to official Ministry of Education roadmaps published on Chinese government portals, the national goal is to make general AI education **basically universal across all primary and secondary schools by 2030**.",
      "## 1. A Spiral Curriculum Starting at Age 6: Discovery Before Coding",
      "Contrary to common assumptions, AI lessons for six-year-olds are not about advanced programming or outsourcing homework to chatbots. Under the national **Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools (2025 Edition)** released in May 2025, instruction follows three developmental stages:",
      "* **Primary school (from age 6):** Focuses on **hands-on, experiential awareness**. Young pupils explore simple voice or image classification activities to grasp that software relies on data and rules rather than human feelings or consciousness.",
      "* **Junior high school:** Shifts toward **cognitive understanding and critical evaluation**, helping adolescents grasp machine learning logic, assess reliability, and spot misinformation.",
      "* **Senior high school:** Emphasizes **applied design and innovation**, including interdisciplinary projects, algorithmic modeling, and social impact analysis.",
      "## 2. Strict Guardrails Against 'Cognitive Offloading'",
      "Crucially, at the same time it mandated early AI literacy, the Ministry of Education issued a companion **Guide to Using Generative Artificial Intelligence by Primary and Secondary School Students (2025 Edition)**.",
      "These rules **explicitly prohibit primary school pupils from using open generative AI tools independently** for coursework or formal evaluations, and remind teachers never to substitute automated tools for human instruction. Educational psychologists warn that unchecked chatbot use in early childhood encourages **cognitive offloading** — weakening working memory, reading stamina, and independent problem-solving.",
      "## 3. Global Benchmarks: UNESCO's Human-Centered AI Framework",
      "China's rollout mirrors broader global debates captured in **UNESCO's AI Competency Framework for Students** (August 2024), which advises introducing age-appropriate AI education from primary school around four pillars: **a human-centered mindset**, **AI ethics** (privacy, fairness, accountability), **foundational techniques**, and **system design**.",
      "Psychopedagogical research highlights why teaching *about* AI early differs from passive screen use: when six-to-eight-year-olds learn how machines work and why they make mistakes, they are less likely to anthropomorphize digital tools—while keeping hands-on play, reading, and face-to-face classroom interaction at the center of childhood.",
      "Sources :\n[1] Ministry of Education of the People's Republic of China (MOE, November 2024). Notice on Strengthening Artificial Intelligence Education in Primary and Secondary Schools (2030 universal literacy goal).\n[2] State Council of China / SCIO (www.gov.cn, 2025). Beijing launches comprehensive AI courses across 1,400+ schools (minimum 8 class hours per year from September 2025).\n[3] China Daily (2025). Beijing introduces compulsory AI education from first grade (~1.83 million students).\n[4] Ministry of Education of China (May 2025). Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools & Guide to Using Generative AI by Students (2025 Editions).\n[5] UNESCO (August 2024). AI Competency Framework for Students. https://www.unesco.org/en/articles/ai-competency-framework-students"
    ],
    titre_ht: "Nan peyi Lachin, timoun yo kòmanse aprann entèlijans atifisyèl depi laj 6 an",
    resume_ht: "Depi rantre septanm 2025 nan vil Peken, plis pase 1 400 lekòl primè ak segondè dwe bay omwen uit èdtan kou sou entèlijans atifisyèl chak ane, depi premye ane primè (laj 6 an). Men an menm tan, Lachin mete gwo règ ki entèdi timoun primè yo sèvi poukont yo ak zouti IA jeneratif pou fè devwa.",
    contenu_ht: [
      "Nan peyi Lachin, aprann konprann kijan entèlijans atifisyèl (IA) fonksyone kòmanse kounye a nan menm laj ak aprann li. Sou desizyon **Ministè Edikasyon Lachin (MOE)** an novanm 2024 ak plan **Komisyon Minisipal Edikasyon Peken** nan pou rantre septanm 2025 lan, plis pase **1 400 lekòl primè ak segondè** nan kapital la — ki gen anviwon **1,83 milyon elèv** — gen obligasyon pou bay **omwen uit èdtan kou IA chak ane**, depi premye ane primè a, vè **6 an**.",
      "Dapre plan nasyonal Ministè Edikasyon an pibliye, objektif Lachin se fè edikasyon sou entèlijans atifisyèl vin jeneralize nan prèske tout lekòl primè ak segondè nan peyi a **nan lane 2030**.",
      "## 1. Yon pwogram etap pa etap depi 6 an : dekouvri anvan pwograme",
      "Dapre direktiv nasyonal me 2025 yo (*Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools*), kou yo pa mande timoun 6 an ekri kòd konplèks :",
      "* **Nan lekòl primè (depi 6 an) :** Elèv yo fè aktivite jwèt ak obsèvasyon pou konprann kijan yon machin rekonèt yon imaj oswa yon vwa ak pou yo wè yon algoritm pa gen santiman imen.",
      "* **Nan kolèj :** Yo aprann lojik aprantisaj otomatik (*machine learning*) ak kijan pou yo verifye enfòmasyon kont fo nouvèl.",
      "* **Nan lise :** Yo devlope pwojè pratik, modèl algoritmik ak refleksyon etik sou enpak teknoloji a.",
      "## 2. Règ sevè kont « parès kognitif »",
      "An me 2025 tou, Ministè Edikasyon Chinwa a pibliye yon gid espesyal sou IA jeneratif ki **entèdi elèv lekòl primè yo sèvi poukont yo ak IA jeneratif** pou fè devwa oswa ekri travay lekòl. Otorite yo vle evite sa sikoloji rele *cognitive offloading* — lè timoun nan kite machin nan reflechi nan plas li nan moman sèvo l ap bati memwa, langaj ak kapasite rezònman.",
      "## 3. Sa UNESCO ak rechèch edikatif yo rekòmande",
      "Nan kad *AI Competency Framework for Students* (out 2024), **UNESCO** ankouraje edikasyon sou IA depi primè sou kat poto : **yon vizyon ki mete moun nan sant la**, **etik ak vi prive**, **baz teknik yo** ak **kreyativite**. Konprann bonè ke yon robo se yon zouti ki ka fè erè pwoteje timoun nan, toutpandan jwèt reyèl, lekti sou papye ak prezans pwofesè a rete esansyèl.",
      "Sources :\n[1] Ministè Edikasyon Repiblik Popilè Lachin (MOE, novanm 2024). Notice on Strengthening AI Education in Primary and Secondary Schools (objektif 2030).\n[2] Konsèy Zafè Leta Lachin / SCIO (www.gov.cn, 2025). Kou obligatwa IA omwen 8 èdtan chak ane nan Peken depi septanm 2025.\n[3] China Daily (2025). Plis pase 1 400 lekòl ak 1,83 milyon elèv nan Peken.\n[4] MOE Lachin (me 2025). Guidelines for AI General Education & Guide to Using Generative AI in Schools.\n[5] UNESCO (out 2024). AI Competency Framework for Students. https://www.unesco.org/en/articles/ai-competency-framework-students"
    ],
    titre_es: "En China, la inteligencia artificial se aprende desde los 6 años",
    resume_es: "Desde septiembre de 2025 en Pekín, más de 1.400 escuelas primarias y secundarias deben impartir al menos ocho horas anuales de inteligencia artificial desde primer grado (6 años). Al mismo tiempo, China fija límites estrictos que prohíben al alumnado de primaria usar IA generativa de forma autónoma para sus tareas.",
    contenu_es: [
      "En China, aprender cómo funciona la inteligencia artificial comienza ahora a la misma edad que aprender a leer. Impulsada por el **Ministerio de Educación de China (MOE)** en noviembre de 2024 y desplegada por la **Comisión Municipal de Educación de Pekín** en septiembre de 2025, la medida exige a más de **1.400 escuelas primarias y secundarias** de la capital —con unos **1,83 millones de estudiantes**— ofrecer **al menos ocho horas lectivas de IA al año** desde el **primer curso de primaria, hacia los 6 años**.",
      "Según la hoja de ruta oficial publicada por las autoridades educativas chinas, el objetivo nacional es lograr que la formación general en inteligencia artificial sea **prácticamente universal en todos los centros escolares del país para 2030**.",
      "## 1. Un currículo progresivo desde los 6 años: descubrir antes de programar",
      "De acuerdo con las directrices nacionales publicadas en mayo de 2025 (*Guidelines for Artificial Intelligence General Education in Primary and Secondary Schools*), la enseñanza se adapta al desarrollo cognitivo:",
      "* **En primaria (desde los 6 años):** Predomina el **aprendizaje lúdico y experiencial**, observando cómo un sistema clasifica imágenes o sonidos para comprender que una máquina sigue datos y reglas, sin conciencia humana.",
      "* **En secundaria básica:** Se profundiza en la **lógica del aprendizaje automático** y en el pensamiento crítico frente a sesgos y desinformación.",
      "* **En bachillerato:** Se orienta hacia el **diseño práctico, la modelización algorítmica y la innovación ética**.",
      "## 2. Límites estrictos frente a la «pereza cognitiva»",
      "Al mismo tiempo, el Ministerio publicó en mayo de 2025 una guía específica sobre IA generativa que **prohíbe a los estudiantes de primaria utilizar herramientas de IA generativa abiertas por su cuenta** para deberes o evaluaciones escolares, y recuerda que la tecnología no debe sustituir al docente. La psicología educativa advierte contra la **descarga cognitiva excesiva**, que debilita la memoria de trabajo y la autonomía intelectual en plena infancia.",
      "## 3. El respaldo del marco ético de la UNESCO",
      "Esta estrategia dialoga con el *Marco de competencias en IA para estudiantes* de la **UNESCO** (agosto de 2024), que propone formar desde primaria en **mentalidad centrada en el ser humano**, **ética y privacidad**, **principios técnicos** y **diseño responsable**, preservando siempre la lectura, el juego y la interacción humana en el aula.",
      "Sources :\n[1] Ministerio de Educación de China (MOE, noviembre de 2024). Notice on Strengthening AI Education in Primary and Secondary Schools (meta nacional 2030).\n[2] Consejo de Estado de China / SCIO (www.gov.cn, 2025). Cursos obligatorios de IA en Pekín (mínimo 8 horas anuales desde septiembre de 2025).\n[3] China Daily (2025). Más de 1.400 centros y ~1,83 millones de alumnos en Pekín.\n[4] MOE de China (mayo de 2025). Guidelines for AI General Education & Guide to Using Generative AI by Students.\n[5] UNESCO (agosto de 2024). AI Competency Framework for Students. https://www.unesco.org/en/articles/ai-competency-framework-students"
    ]
  },
  {
    id: "arreter-scroll-productivite",
    urlStatique: "10-regles-pour-arreter-le-scroll-et-devenir-plus-productif.html",
    aLaUne: false,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-05T16:20:00.000Z",
    dateModif: "2026-12-05T16:20:00.000Z",
    image: "/images/arreter-scroll-productivite.webp",
    imageWidth: 1280,
    imageHeight: 720,
    imageAlt: "Personne concentrée à son bureau devant un carnet ouvert et un ordinateur portable, téléphone retourné et tenu à l'écart dans la lumière du matin",
    motsCles: "arrêter le scroll, productivité, concentration, attention, smartphone, dopamine, détox numérique, résidu d'attention, psychologie cognitive, Educa-Psy",
    titre: "10 règles pour arrêter le scroll et devenir plus productif",
    resume: "Ouvrir son téléphone pour « deux minutes » et relever la tête quarante minutes plus tard : le défilement infini exploite nos circuits attentionnels. Voici 10 règles concrètes, appuyées par la psychologie cognitive et les neurosciences, pour reprendre le contrôle sur votre temps et retrouver une concentration durable.",
    contenu: [
      "Vous déverrouillez votre smartphone pour vérifier l'heure ou répondre à un message urgent, et trente minutes plus tard vous faites encore défiler des vidéos courtes sans vous rappeler pourquoi vous l'avez pris en main. Ce phénomène n'est pas un simple manque de volonté : les fils d'actualité infinis exploitent la **récompense variable**, le mécanisme même qui stimule la **dopamine** dans l'anticipation d'une nouveauté (Berridge et Robinson, 2016).",
      "Bonne nouvelle : la psychologie expérimentale et les sciences du comportement ont testé des leviers simples pour casser cet automatisme sans renoncer à votre vie numérique. Voici **10 règles concrètes pour arrêter le scroll et devenir plus productif au quotidien**.",
      "## 1. Éloigner physiquement le smartphone pendant les blocs de travail",
      "Retourner son téléphone écran contre la table ne suffit pas. Dans une étude célèbre publiée dans le *Journal of the Association for Consumer Research*, Adrian Ward et ses collègues (2017) ont montré que la **simple présence du smartphone sur le bureau** — même éteint ou en silencieux — réduit la mémoire de travail et l'intelligence fluide disponible, car le cerveau dépense de l'énergie en continu pour inhiber l'envie de vérifier l'appareil. **Règle pratique :** posez votre téléphone dans une autre pièce ou dans un sac fermé pendant vos sessions de travail ou d'étude.",
      "## 2. Passer l'écran en niveaux de gris (noir et blanc)",
      "Les icônes rouges, badges de notification et vidéos saturées sont conçus pour capter le cortex visuel. Des études menées auprès d'étudiants (Holte et Ferraro, 2020 ; Dekker et Baumgartner, 2024) montrent que le passage en **mode niveaux de gris** réduit mécaniquement le temps d'écran quotidien de **20 à 38 minutes** et donne un plus grand sentiment de contrôle, car l'utilisateur referme plus vite chaque session devenue visuellement moins stimulante.",
      "## 3. Couper toutes les notifications non humaines",
      "Dans une expérience de Kostadin Kushlev, Jason Proulx et Elizabeth Dunn (2016), le simple fait de maintenir les alertes activées pendant une semaine provoque une hausse significative des symptômes d'**inattention** et d'agitation mentale, même chez des personnes sans trouble de l'attention. Désactivez toutes les alertes des réseaux sociaux, actualités et promotions ; ne conservez que les appels et messages directs de personnes réelles.",
      "## 4. Éliminer le « résidu d'attention » grâce au monotâche",
      "Chaque micro-coupure pour jeter un œil à un fil d'actualité coûte bien plus cher que les trente secondes passées sur l'écran. La chercheuse **Sophie Leroy** (2009) a démontré l'existence du **résidu d'attention** : lorsqu'on passe rapidement d'une tâche à une distraction puis qu'on revient à son travail, une partie de l'attention reste accrochée à la stimulation précédente, réduisant fortement la qualité de réflexion. Travaillez par blocs chronométrés (25 à 50 minutes) sur **une seule tâche définie**.",
      "## 5. Remplacer la volonté par une règle « Si… alors… »",
      "Se dire « je vais moins scroller aujourd'hui » reste trop vague pour résister à l'ennui ou au stress. En psychologie de l'autorégulation, **Peter Gollwitzer** (1999) a montré que les **intentions d'implémentation** sous forme *« Si X se produit, alors je fais Y »* décuplent la réussite. Exemple concret : *« Si je ressens l'envie d'ouvrir TikTok ou Instagram pendant mon travail, alors je bois un verre d'eau et j'écris la prochaine phrase de mon devoir. »*",
      "## 6. Plafonner les réseaux sociaux à 30 minutes par jour",
      "Plutôt qu'une interdiction totale souvent suivie d'un effet rebond, une étude expérimentale dirigée par Melissa Hunt et ses collègues (*Journal of Social and Clinical Psychology*, 2018) révèle que limiter l'usage des réseaux sociaux à environ **30 minutes par jour** pendant trois semaines entraîne une baisse significative de la **solitude** et des **symptômes dépressifs** tout en libérant plusieurs heures productives par semaine.",
      "## 7. Ajouter une friction d'accès avant chaque application piège",
      "Les applications les plus addictives sont accessibles en un seul tapotement sur l'écran d'accueil. Déplacez-les dans un dossier en dernière page, déconnectez-vous après usage ou imposez un minuteur d'ouverture de 10 secondes via le contrôle du temps d'écran : cette courte **friction intentionnelle** laisse le temps au cortex préfrontal de reprendre la main sur le réflexe automatique.",
      "## 8. Préserver les 45 premières minutes du matin sans écran",
      "Consulter son téléphone dès le réveil plonge immédiatement le cerveau en mode **réactif** (nouvelles anxiogènes, comparaisons sociales, messages des autres) avant même d'avoir fixé ses propres priorités. Consacrez les 30 à 45 premières minutes de la journée à l'hydratation, au mouvement, au petit-déjeuner ou à votre tâche la plus importante avant d'ouvrir le moindre fil social.",
      "## 9. Instaurer un couvre-feu numérique avant de dormir",
      "Le scroll nocturne dans le lit cumule deux effets délétères : la lumière des écrans retarde la sécrétion de **mélatonine** et fragmente le sommeil paradoxal (Chang et al., 2015, *PNAS*), tandis que la stimulation émotionnelle maintient l'éveil cognitif. Chargez votre téléphone hors de la chambre et remplacez les 30 dernières minutes par un livre papier ou quelques lignes dans un carnet. Un meilleur sommeil reste le premier multiplicateur de productivité du lendemain.",
      "## 10. Reconstruire une « tolérance au calme » et remplacer l'habitude",
      "On ne supprime pas une habitude de scroll par le vide : on la remplace par une récompense plus saine (carnet d'idées, marche de dix minutes, lecture, appel à un proche). Accepter deux minutes d'ennui dans une file d'attente sans sortir son téléphone réentraîne progressivement le cerveau à l'**attention profonde** — la compétence la plus rare et la plus rentable dans les études comme au travail.",
      "Sources :\n[1] Ward, A. F., Duke, K., Gneezy, A. & Bos, M. W. (2017). « Brain Drain: The Mere Presence of One's Own Smartphone Reduces Available Cognitive Capacity », Journal of the Association for Consumer Research, 2(2), p. 140-154.\n[2] Kushlev, K., Proulx, J. & Dunn, E. W. (2016). « 'Silence Your Phones': Smartphone Notifications Increase Inattention and Hyperactivity Symptoms », Proceedings of the 2016 CHI Conference on Human Factors in Computing Systems.\n[3] Holte, A. J. & Ferraro, F. R. (2020) / Dekker, C. A. & Baumgartner, S. E. (2024). Études expérimentales sur la réduction du temps d'écran via le mode niveaux de gris.\n[4] Leroy, S. (2009). « Why is it so hard to do my work? The challenge of attention residue when switching between work tasks », Organizational Behavior and Human Decision Processes, 109(2), p. 168-181.\n[5] Hunt, M. G., Marx, R., Lipson, C. & Young, J. (2018). « No More FOMO: Limiting Social Media Decreases Loneliness and Depression », Journal of Social and Clinical Psychology, 37(10), p. 751-768.\n[6] Gollwitzer, P. M. (1999). « Implementation intentions: Strong effects of simple plans », American Psychologist, 54(7), p. 493-503.\n[7] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », American Psychologist, 71(8), p. 670-679.\n[8] Chang, A.-M. et al. (2015). « Evening use of light-emitting eReaders negatively affects sleep, circadian timing, and next-morning alertness », PNAS, 112(4), p. 1232-1237."
    ],
    titre_en: "10 Science-Backed Rules to Stop Scrolling and Become More Productive",
    resume_en: "Unlocking your phone 'for two minutes' and looking up forty minutes later is not a failure of willpower — infinite feeds exploit our attention circuitry. Here are 10 practical rules backed by cognitive psychology and neuroscience to break the scrolling habit and reclaim deep productivity.",
    contenu_en: [
      "You pick up your smartphone to check the time or answer one message, and thirty minutes later you are still swiping through short videos. Infinite feeds are engineered around **variable rewards**, driving **dopamine** anticipation loops (Berridge & Robinson, 2016). Fortunately, behavioral science offers concrete ways to break the loop and rebuild sustained focus.",
      "## 1. Put Your Phone in Another Room During Focus Blocks",
      "Even turned face down on your desk, a smartphone taxes working memory and fluid intelligence because your brain expends effort inhibiting the urge to check it (Ward et al., 2017, *Journal of the Association for Consumer Research*). Leave it in another room or inside a closed bag during study and deep-work blocks.",
      "## 2. Switch Your Screen to Grayscale",
      "Removing bright badges and saturated visuals weakens screen pull. Controlled experiments (Holte & Ferraro, 2020; Dekker & Baumgartner, 2024) show grayscale mode cuts daily screen time by roughly **20 to 38 minutes** and boosts perceived control.",
      "## 3. Mute All Non-Human Notifications",
      "Kushlev, Proulx, and Dunn (2016) demonstrated that active smartphone alerts trigger measurable spikes in **inattention and mental restlessness** even in healthy adults. Turn off social, news, and promo alerts; keep only real human calls and direct messages.",
      "## 4. Protect Single-Tasking Against 'Attention Residue'",
      "Every quick feed check leaves behind **attention residue** (Sophie Leroy, 2009), keeping part of your working memory stuck on the distraction instead of your main task. Use clear 25-to-50-minute single-task timers.",
      "## 5. Replace Vague Willpower With an 'If–Then' Plan",
      "Peter Gollwitzer (1999) showed that **implementation intentions** (*'If situation X occurs, then I do Y'*) dramatically improve self-regulation. Example: *'If I feel the urge to open social media during work, then I take a sip of water and write one sentence.'*",
      "## 6. Cap Social Media at 30 Minutes a Day",
      "In a randomized trial, Hunt et al. (2018) found that limiting social media to **30 minutes daily** for three weeks significantly reduced **loneliness and depressive symptoms** while freeing up hours each week.",
      "## 7. Add Friction Before Tempting Apps",
      "Move scrolling apps off your home screen, log out after sessions, or enable a 10-second app-delay timer so your deliberate goals override automatic thumb habits.",
      "## 8. Keep the First 45 Minutes of Your Morning Screen-Free",
      "Checking feeds upon waking pushes your brain into reactive stress before you set daily priorities. Protect your first morning window for movement, breakfast, or your top task.",
      "## 9. Set a Digital Curfew Outside the Bedroom",
      "Evening light-emitting screens suppress melatonin and impair next-morning alertness (Chang et al., 2015, *PNAS*). Charge your phone outside your bedroom and read on paper before sleep.",
      "## 10. Rebuild Tolerance for Quiet Boredom",
      "Instead of eliminating screen habits into a void, replace micro-scroll moments in queues or breaks with a small notebook, a short walk, or deep breathing—retraining your brain for sustained concentration.",
      "Sources :\n[1] Ward, A. F., Duke, K., Gneezy, A. & Bos, M. W. (2017). « Brain Drain: The Mere Presence of One's Own Smartphone Reduces Available Cognitive Capacity », Journal of the Association for Consumer Research, 2(2).\n[2] Kushlev, K., Proulx, J. & Dunn, E. W. (2016). « Silence Your Phones: Smartphone Notifications Increase Inattention and Hyperactivity Symptoms », CHI 2016.\n[3] Holte, A. J. & Ferraro, F. R. (2020) / Dekker, C. A. & Baumgartner, S. E. (2024). Grayscale smartphone screen-time interventions.\n[4] Leroy, S. (2009). « Why is it so hard to do my work? The challenge of attention residue when switching between work tasks », OBHDP, 109(2).\n[5] Hunt, M. G. et al. (2018). « No More FOMO: Limiting Social Media Decreases Loneliness and Depression », Journal of Social and Clinical Psychology, 37(10).\n[6] Gollwitzer, P. M. (1999). « Implementation intentions: Strong effects of simple plans », American Psychologist, 54(7).\n[7] Chang, A.-M. et al. (2015). « Evening use of light-emitting eReaders negatively affects sleep », PNAS, 112(4)."
    ],
    titre_ht: "10 règ pou w sispann scrolle epi vin pi pwodiktif chak jou",
    resume_ht: "Ou pran telefòn ou pou « de minit » epi ou leve tèt ou karant minit apre : defilman san fen an eksplwate sikui atansyon sèvo a. Men 10 règ konkrè ki baze sou sikoloji kognitif pou w reprann kontwòl tan w ak konsantrasyon w.",
    contenu_ht: [
      "Lè w louvri telefòn ou pou w gade lè a epi ou pase trant minit ap scrolle videyo, se pa sèlman yon pwoblèm volonte : rezo sosyal yo sèvi ak rekonpans enprevizib ki aktive **dopamine** (Berridge ak Robinson, 2016). Men **10 règ syantifik** pou w sispann scrolle epi vin pi pwodiktif :",
      "## 1. Mete telefòn nan nan yon lòt chanm lè w ap travay",
      "Menm lè l vire tèt anba sou biwo a, prezans telefòn nan pran yon pati nan memwa travay sèvo a (Ward et al., 2017). Kite l nan yon lòt chanm oswa nan yon sak fèmen pandan sesyon etid ou yo.",
      "## 2. Mete ekran an an nwa e blan",
      "Etid yo (Holte ak Ferraro, 2020 ; Dekker ak Baumgartner, 2024) montre mòd gri a koupe tan ekran chak jou ant **20 ak 38 minit** paske aplikasyon yo vin mwens atiran vizyèlman.",
      "## 3. Koupe tout notifikasyon ki pa soti nan moun reyèl",
      "Kushlev et al. (2016) montre alèt san rete yo ogmante mank konsantrasyon ak ajitasyon mantal. Kite sèlman apèl ak mesaj dirèk moun enpòtan yo.",
      "## 4. Fè yon sèl travay alafwa pou evite « rès atansyon »",
      "Chak ti koudèy sou telefòn nan kite yon **rès atansyon** (Sophie Leroy, 2009) ki ralanti sèvo a lè w retounen nan travay ou. Travay pa blòk 25 a 50 minit san koupe.",
      "## 5. Sèvi ak yon règ « Si… lè sa a… »",
      "Peter Gollwitzer (1999) montre plan presi *« Si mwen anvi louvri TikTok pandan m ap etidye, lè sa a m ap bwè yon vè dlo epi ekri yon fraz »* miltipliye siksè kont distraksyon.",
      "## 6. Limite rezo sosyal yo a 30 minit pa jou",
      "Hunt et al. (2018) demontre limite rezo sosyal a 30 minit pa jou pandan twa semèn diminye santiman solitid ak sentòm depresyon.",
      "## 7. Ajoute friksyon anvan aplikasyon ki pi pran tan w yo",
      "Retire yo sou premye ekran an oswa mete yon delè 10 segonn anvan yo louvri pou w ka reflechi anvan w antre.",
      "## 8. Pwoteje premye 45 minit maten an san ekran",
      "Evite plonje nan nouvèl ak mesaj lè w fèk leve anvan w kòmanse priyorite pa w pou jounen an.",
      "## 9. Kite telefòn nan deyò chanm nan lannuit",
      "Limyè ekran lannuit deregle melatonin ak dòmi (Chang et al., 2015, *PNAS*). Li yon liv sou papye anvan w dòmi pou w leve ak tout enèji w.",
      "## 10. Ranplase abitid scroll la ak poz ki fè w byen",
      "Pote yon ti kaye, fè yon ti mache oswa pran yon poz respirasyon olye w rale telefòn nan chak fwa w ap tann.",
      "Sources :\n[1] Ward, A. F. et al. (2017). Journal of the Association for Consumer Research, 2(2).\n[2] Kushlev, K., Proulx, J. & Dunn, E. W. (2016). CHI 2016.\n[3] Holte, A. J. & Ferraro, F. R. (2020) / Dekker, C. A. & Baumgartner, S. E. (2024).\n[4] Leroy, S. (2009). OBHDP, 109(2).\n[5] Hunt, M. G. et al. (2018). Journal of Social and Clinical Psychology, 37(10).\n[6] Gollwitzer, P. M. (1999). American Psychologist, 54(7).\n[7] Chang, A.-M. et al. (2015). PNAS, 112(4)."
    ],
    titre_es: "10 reglas para dejar de hacer scroll y volverte más productivo",
    resume_es: "Desbloquear el móvil «para dos minutos» y levantar la vista cuarenta minutos después no es solo falta de voluntad: el scroll infinito explota los circuitos de recompensa del cerebro. Aquí tienes 10 reglas respaldadas por la psicología cognitiva para recuperar tu enfoque y multiplicar tu productividad.",
    contenu_es: [
      "Desbloqueas el teléfono para mirar la hora y media hora después sigues deslizando vídeos cortos sin parar. Los feeds infinitos aprovechan las **recompensas variables** que disparan la **dopamina** (Berridge y Robinson, 2016). La psicología experimental ofrece estrategias claras para romper este automatismo.",
      "## 1. Deja el teléfono en otra habitación mientras trabajas",
      "Incluso boca abajo y en silencio sobre el escritorio, la mera presencia del móvil consume memoria de trabajo y capacidad cognitiva (Ward et al., 2017). Apártalo físicamente durante tus bloques de concentración.",
      "## 2. Activa la pantalla en escala de grises",
      "Eliminar colores llamativos e iconos saturados reduce el atractivo visual del dispositivo y recorta el uso diario entre **20 y 38 minutos** (Holte y Ferraro, 2020; Dekker y Baumgartner, 2024).",
      "## 3. Silencia todas las notificaciones no humanas",
      "Kushlev, Proulx y Dunn (2016) demostraron que las alertas continuas elevan la **inatención y la inquietud mental**. Conserva únicamente llamadas y mensajes directos de personas reales.",
      "## 4. Protege el enfoque único frente al «residuo de atención»",
      "Cada microinterrupción deja un **residuo de atención** (Sophie Leroy, 2009) que deteriora la tarea principal al volver. Trabaja en bloques cronometrados de 25 a 50 minutos sin cambiar de actividad.",
      "## 5. Sustituye la fuerza de voluntad por un plan «Si… entonces…»",
      "Peter Gollwitzer (1999) demostró que las **intenciones de implementación** (*«Si siento ganas de abrir redes mientras estudio, entonces bebo agua y escribo una frase más»*) multiplican el autocontrol.",
      "## 6. Limita las redes sociales a 30 minutos al día",
      "Hunt et al. (2018) observaron que restringir el uso a **30 minutos diarios** durante tres semanas reduce significativamente la **soledad y los síntomas depresivos**.",
      "## 7. Añade fricción antes de abrir las aplicaciones adictivas",
      "Quítalas de la pantalla principal o configura un retardo de 10 segundos para que tu decisión consciente frene el gesto automático.",
      "## 8. Reserva los primeros 45 minutos de la mañana sin pantallas",
      "Mirar el móvil nada más despertar pone al cerebro en modo reactivo antes de definir tus prioridades del día.",
      "## 9. Establece un toque de queda digital fuera del dormitorio",
      "La luz de las pantallas por la noche frena la melatonina y perjudica la alerta matutina (Chang et al., 2015, *PNAS*). Carga el teléfono fuera de tu cuarto y lee en papel antes de dormir.",
      "## 10. Entrena la tolerancia al silencio y reemplaza el hábito",
      "Sustituye los momentos de espera con una libreta, una breve caminata o lectura para devolverle al cerebro su capacidad de concentración profunda.",
      "Sources :\n[1] Ward, A. F. et al. (2017). Journal of the Association for Consumer Research, 2(2).\n[2] Kushlev, K., Proulx, J. & Dunn, E. W. (2016). CHI 2016.\n[3] Holte, A. J. & Ferraro, F. R. (2020) / Dekker, C. A. & Baumgartner, S. E. (2024).\n[4] Leroy, S. (2009). OBHDP, 109(2).\n[5] Hunt, M. G. et al. (2018). Journal of Social and Clinical Psychology, 37(10).\n[6] Gollwitzer, P. M. (1999). American Psychologist, 54(7).\n[7] Chang, A.-M. et al. (2015). PNAS, 112(4)."
    ]
  },
  {
    id: "reflexes-gerer-stress",
    urlStatique: "6-reflexes-mieux-gerer-stress.html",
    frUniquement: true,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-10T12:00:00.000Z",
    dateModif: "2026-12-10T12:00:00.000Z",
    image: "images/stress-couverture.png",
    imageWidth: 1080,
    imageHeight: 1350,
    imageAlt: "Affiche : 6 réflexes pour mieux gérer son stress",
    motsCles: "gérer son stress, stress, respiration, sommeil, émotions, santé mentale, bien-être, psychologie, Educa-Psy",
    titre: "6 réflexes pour mieux gérer son stress",
    resume: "Le stress fait partie de la vie, mais il se gère. Voici 6 réflexes simples et concrets, à essayer dès aujourd'hui : respirer lentement, nommer ses émotions, bouger, protéger son sommeil, découper les problèmes et en parler.",
    contenu: [
      "Le stress fait partie de la vie, mais il se gère. Voici 6 réflexes simples et concrets, à essayer dès aujourd'hui.",
      "## 1. Respirer lentement",
      "![Réflexe 1 : respirer lentement](images/stress-01-respirer.png)",
      "**En bref :** Ralentir la respiration, avec une expiration plus longue que l'inspiration, aide le corps à sortir du mode alerte.",
      "**Exemple :** Avant une réunion ou un examen : inspirez 4 secondes, expirez 6 secondes, cinq fois de suite.",
      "**Réflexe :** Expirez plus longtemps que vous n'inspirez.",
      "## 2. Nommer ce que l'on ressent",
      "![Réflexe 2 : nommer ce que l'on ressent](images/stress-02-nommer.png)",
      "**En bref :** Mettre des mots sur une émotion aide à prendre du recul et à mieux la gérer.",
      "**Exemple :** « Je suis anxieux parce que demain est important » plutôt que « tout va mal ».",
      "**Réflexe :** Dites-le à voix haute ou écrivez-le.",
      "## 3. Bouger son corps",
      "![Réflexe 3 : bouger son corps](images/stress-03-bouger.png)",
      "**En bref :** Marcher ou s'étirer aide à relâcher les tensions accumulées dans le corps pendant les moments de stress.",
      "**Exemple :** Dix minutes de marche entre deux tâches, ou quelques étirements au réveil.",
      "**Réflexe :** Un peu chaque jour vaut mieux qu'un grand effort rare.",
      "## 4. Protéger son sommeil",
      "![Réflexe 4 : protéger son sommeil](images/stress-04-sommeil.png)",
      "**En bref :** Dormir trop peu rend plus irritable et plus sensible au stress de la journée suivante.",
      "**Exemple :** Se coucher à heure régulière et laisser le téléphone loin du lit.",
      "**Réflexe :** Gardez des horaires de sommeil réguliers.",
      "## 5. Découper les problèmes",
      "![Réflexe 5 : découper les problèmes](images/stress-05-decouper.png)",
      "**En bref :** Un gros problème paraît moins écrasant lorsqu'on le divise en petites étapes réalisables.",
      "**Exemple :** Lister trois actions pour aujourd'hui plutôt que trente pour la semaine.",
      "**Réflexe :** Une seule chose à la fois.",
      "## 6. En parler à quelqu'un",
      "![Réflexe 6 : en parler à quelqu'un](images/stress-06-parler.png)",
      "**En bref :** Partager ses difficultés avec un proche de confiance ou un professionnel allège la charge mentale.",
      "**Exemple :** Appeler un ami de confiance, ou consulter un psychologue si la détresse dure.",
      "**Réflexe :** Demander de l'aide est une force.",
      "![Educa-Psy : prenez soin de votre esprit — contacts](images/stress-07-contact.png)",
      "*Ces conseils sont généraux et ne remplacent pas l'avis d'un professionnel de la santé.*"
    ]
  },
  {
    id: "habitudes-enfant-apprendre",
    urlStatique: "6-habitudes-enfant-mieux-apprendre.html",
    frUniquement: true,
    categorie: "Éducation",
    auteur: "Stanley Mazile",
    date: "2026-12-10T12:00:00.000Z",
    dateModif: "2026-12-10T12:00:00.000Z",
    image: "images/education-01-couverture.png",
    imageWidth: 1080,
    imageHeight: 1350,
    imageAlt: "Affiche : 6 habitudes pour aider votre enfant à mieux apprendre",
    motsCles: "aider son enfant à apprendre, éducation, parentalité, devoirs, lecture, motivation, confiance en soi, Educa-Psy",
    titre: "6 habitudes pour aider votre enfant à mieux apprendre",
    resume: "Parents, enseignants : de petits gestes qui comptent. Voici 6 habitudes simples pour aider votre enfant à mieux apprendre : routine d'étude, féliciter l'effort, lire ensemble, un coin calme, écouter et dialoguer avec l'école.",
    contenu: [
      "Parents, enseignants : de petits gestes qui comptent. Voici 6 habitudes simples pour aider votre enfant à mieux apprendre.",
      "## 1. Une routine d'étude",
      "![Habitude 1 : une routine d'étude](images/education-02-routine-d-etude.png)",
      "**En bref :** Un horaire régulier rassure l'enfant et l'aide à prendre l'habitude de travailler.",
      "**Exemple :** Même heure chaque soir, 30 minutes sans distraction, avec une courte pause.",
      "**Réflexe :** La régularité compte plus que la durée.",
      "## 2. Féliciter l'effort",
      "![Habitude 2 : féliciter l'effort](images/education-03-feliciter-l-effort.png)",
      "**En bref :** Valoriser l'effort, et pas seulement la note, nourrit la motivation et la confiance en soi.",
      "**Exemple :** « Tu as bien persévéré sur ce problème » plutôt que seulement « Bravo, 18/20 ».",
      "**Réflexe :** Louez le travail, pas seulement le résultat.",
      "## 3. Lire ensemble",
      "![Habitude 3 : lire ensemble](images/education-04-lire-ensemble.png)",
      "**En bref :** La lecture partagée enrichit le vocabulaire et donne le goût d'apprendre.",
      "**Exemple :** Quinze minutes de lecture avant le coucher, en alternant les pages.",
      "**Réflexe :** Demandez-lui de raconter ce qu'il a lu.",
      "## 4. Un coin calme",
      "![Habitude 4 : un coin calme](images/education-05-coin-calme.png)",
      "**En bref :** Un espace dédié, bien éclairé et peu bruyant, aide l'enfant à se concentrer.",
      "**Exemple :** Une table, de la lumière, les cahiers à portée de main et le téléphone loin.",
      "**Réflexe :** Peu de bruit, peu d'écrans.",
      "## 5. Écouter les difficultés",
      "![Habitude 5 : écouter les difficultés](images/education-06-ecouter.png)",
      "**En bref :** Quand un enfant peine, il y a souvent une raison : fatigue, peur de se tromper, besoin d'aide.",
      "**Exemple :** Demander « Qu'est-ce qui est difficile pour toi ? » avant de gronder.",
      "**Réflexe :** Comprendre avant de corriger.",
      "## 6. Dialoguer avec l'école",
      "![Habitude 6 : dialoguer avec l'école](images/education-07-ecole.png)",
      "**En bref :** Parents et enseignants se complètent : l'enfant progresse mieux quand ils communiquent.",
      "**Exemple :** Rencontrer l'enseignant régulièrement, pas seulement en cas de problème.",
      "**Réflexe :** Une équipe autour de l'enfant.",
      "![Educa-Psy : accompagnons chaque enfant — contacts](images/education-08-contact.png)",
      "*Les prestations et modalités sont à confirmer avec l'équipe selon le contexte.*"
    ]
  },
  {
    id: "biais-cognitifs",
    urlStatique: "6-biais-cognitifs.html",
    frUniquement: true,
    categorie: "Psychologie",
    auteur: "Stanley Mazile",
    date: "2026-12-10T12:00:00.000Z",
    dateModif: "2026-12-10T12:00:00.000Z",
    image: "images/biais-01-couverture.png",
    imageWidth: 1080,
    imageHeight: 1350,
    imageAlt: "Affiche : 6 biais qui influencent vos décisions",
    motsCles: "biais cognitifs, biais de confirmation, aversion à la perte, effet de halo, statu quo, effet de cadrage, disponibilité, psychologie cognitive, Educa-Psy",
    titre: "6 biais qui influencent vos décisions",
    resume: "Notre cerveau nous joue des tours sans qu'on s'en rende compte. Voici 6 biais qui influencent nos décisions : le biais de confirmation, l'aversion à la perte, l'effet de halo, le statu quo, l'effet de cadrage et la disponibilité. Reconnaissez-les pour mieux choisir.",
    contenu: [
      "Notre cerveau nous joue des tours sans qu'on s'en rende compte. Voici 6 biais qui influencent nos décisions.",
      "## 1. Le biais de confirmation",
      "![Biais 1 : le biais de confirmation](images/biais-02-biais-de-confirmation.svg)",
      "**En bref :** Nous retenons surtout les informations qui confirment ce que nous croyons déjà.",
      "**Exemple :** Ne suivre que les pages et les personnes qui pensent comme nous.",
      "**Réflexe :** Cherchez une source qui dit le contraire.",
      "## 2. L'aversion à la perte",
      "![Biais 2 : l'aversion à la perte](images/biais-03-aversion-a-la-perte.svg)",
      "**En bref :** Perdre quelque chose pèse psychologiquement plus que gagner la même chose.",
      "**Exemple :** Garder un mauvais investissement pour ne pas « perdre » ce qu'on a déjà mis.",
      "**Réflexe :** Demandez-vous : le choisirais-je aujourd'hui ?",
      "## 3. L'effet de halo",
      "![Biais 3 : l'effet de halo](images/biais-04-effet-de-halo.svg)",
      "**En bref :** Une qualité visible influence notre jugement sur tout le reste d'une personne.",
      "**Exemple :** Croire qu'une personne bien habillée ou à l'aise à l'oral est forcément plus compétente.",
      "**Réflexe :** Jugez les actes, pas l'apparence.",
      "## 4. Le biais du statu quo",
      "![Biais 4 : le biais du statu quo](images/biais-05-statu-quo.svg)",
      "**En bref :** Nous préférons ce qui existe déjà, même lorsqu'une meilleure option est possible.",
      "**Exemple :** Garder une habitude ou un fournisseur uniquement parce qu'ils sont familiers.",
      "**Réflexe :** Comparez avec une vraie alternative.",
      "## 5. L'effet de cadrage",
      "![Biais 5 : l'effet de cadrage](images/biais-06-effet-de-cadrage.svg)",
      "**En bref :** La façon de présenter une information change notre décision, même si les faits sont identiques.",
      "**Exemple :** « 90 % de réussite » séduit plus que « 10 % d'échec », alors que c'est la même chose.",
      "**Réflexe :** Reformulez l'information dans l'autre sens.",
      "## 6. Le biais de disponibilité",
      "![Biais 6 : le biais de disponibilité](images/biais-07-disponibilite.svg)",
      "**En bref :** Nous jugeons probable ce qui nous vient facilement à l'esprit.",
      "**Exemple :** Craindre un événement vu aux informations plus qu'un risque banal du quotidien.",
      "**Réflexe :** Cherchez les chiffres, pas l'impression.",
      "![Educa-Psy : pensez plus librement — contacts](images/biais-08-contact.svg)",
      "*Les biais cognitifs sont des tendances courantes de la pensée, décrites en psychologie cognitive.*"
    ]
  }
];
// Migration terminée le 28 novembre 2026 : tous les articles vivent désormais
// dans Firestore (collection « articles ») et sont gérés depuis la page admin.
// Les pages statiques portent l’identifiant du document Firestore correspondant.

function normaliserArticle(article) {
  if (!article) return article;
  return {
    ...article,
    categorie: normaliserCategorieArticle(article.categorie)
  };
}

function slugifyCategorie(categorie) {
  if (!categorie) return "";
  const cleNormalisee = retirerAccents(categorie.toLowerCase()).trim();
  if (CATEGORIES_SLUGS_COURTS[cleNormalisee]) {
    return CATEGORIES_SLUGS_COURTS[cleNormalisee];
  }
  return slugify(categorie);
}

function normaliserCategorie(cat) {
  if (!cat) return "";
  return retirerAccents(cat.toLowerCase()).trim();
}

function correspondCategorie(catArticle, catFiltre) {
  if (!catFiltre || catFiltre === "Tous") return true;
  return normaliserCategorie(catArticle) === normaliserCategorie(catFiltre);
}

function obtenirImageArticle(article) {
  if (article && article.image && typeof article.image === "string" && article.image.trim()) {
    return article.image.trim();
  }
  return "images/logo.webp";
}

function calculerTempsLecture(contenuArray) {
  const suffixe = (typeof window !== "undefined" && window.EducaPsyI18n)
    ? window.EducaPsyI18n.texte("temps_lecture_suffixe")
    : "min de lecture";
  if (!contenuArray || !contenuArray.length) return `1 ${suffixe}`;
  const texteNettoye = contenuArray
    .filter(bloc => typeof bloc === "string")
    .map(bloc => bloc
      .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/<[^>]+>/g, " "))
    .join(" ")
    .trim();
  if (!texteNettoye) return `1 ${suffixe}`;
  const mots = texteNettoye.split(/\s+/).filter(Boolean).length;
  const minutes = Math.max(1, Math.ceil(mots / 200));
  return `${minutes} ${suffixe}`;
}

/* ---------- Carousel d'images ---------- */

let compteurCarousel = 0;

function formaterCarousel(texte) {
  if (!texte) return "";
  const images = [];
  const regex = /!\[([^\]]*)\]\(((?:https?:\/\/|images\/|\.?\/)[^\s)]+)\)/g;
  let m;
  while ((m = regex.exec(texte)) !== null) {
    images.push({ alt: m[1] || "", url: m[2] });
  }
  if (!images.length) return "";

  const id = `carousel-${compteurCarousel++}`;
  const slides = images.map((img, i) => {
    const estSvg = /\.svg(?:[?#].*)?$/i.test(img.url);
    return `<div class="carousel-slide ${i === 0 ? "active" : ""}">
       <img src="${absolutiserSrcImage(img.url)}" alt="${img.alt}" loading="lazy" onerror="this.onerror=null;this.src='/images/logo.webp'">
       ${!estSvg && img.alt ? `<figcaption class="carousel-caption">${img.alt}</figcaption>` : ""}
     </div>`;
  }).join("");
  const dots = images.length > 1 ? images.map((_, i) =>
    `<button type="button" class="carousel-dot ${i === 0 ? "active" : ""}"
       data-index="${i}" aria-label="Image ${i + 1}"></button>`).join("") : "";
  const navs = images.length > 1 ? `
      <button type="button" class="carousel-nav prev" aria-label="${echapperHTML(tI18n("image_precedente", "Image précédente"))}">‹</button>
      <button type="button" class="carousel-nav next" aria-label="${echapperHTML(tI18n("image_suivante", "Image suivante"))}">›</button>` : "";

  return `
    <div class="article-carousel" id="${id}" data-index="0" data-total="${images.length}">
      <div class="carousel-track">${slides}</div>${navs}
      <div class="carousel-dots">${dots}</div>
    </div>`;
}

function initCarousels(racine) {
  const conteneur = racine || document;
  conteneur.querySelectorAll(".article-carousel").forEach(carousel => {
    if (carousel.dataset.init) return;
    carousel.dataset.init = "1";

    const total = parseInt(carousel.dataset.total, 10);
    const track = carousel.querySelector(".carousel-track");
    const dots = carousel.querySelectorAll(".carousel-dot");
    const btnPrev = carousel.querySelector(".carousel-nav.prev");
    const btnNext = carousel.querySelector(".carousel-nav.next");

    function afficherSlide(index) {
      carousel.dataset.index = index;
      track.style.transform = `translateX(-${index * 100}%)`;
      dots.forEach((d, i) => d.classList.toggle("active", i === index));
    }

    if (btnPrev) {
      btnPrev.addEventListener("click", () => {
        const i = (parseInt(carousel.dataset.index, 10) - 1 + total) % total;
        afficherSlide(i);
      });
    }
    if (btnNext) {
      btnNext.addEventListener("click", () => {
        const i = (parseInt(carousel.dataset.index, 10) + 1) % total;
        afficherSlide(i);
      });
    }
    dots.forEach(dot => {
      dot.addEventListener("click", () => afficherSlide(parseInt(dot.dataset.index, 10)));
    });
  });
}

function parserSources(texte) {
  if (!texte) return null;
  const estSources = (
    texte.includes("Sources et liens utiles") ||
    texte.includes("**Sources :**") ||
    texte.startsWith("Sources :")
  );
  if (!estSources) return null;

  // Cas 1 : Liens markdown du type "- [Titre](url)" ou "[Titre](url)"
  const regexLiens = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  const liens = [];
  let m;
  while ((m = regexLiens.exec(texte)) !== null) {
    liens.push({ titre: m[1], url: m[2] });
  }

  // Cas 2 : Numérotation du type "[1] ... [2] ... [3] ..."
  const regexNumerote = /\[(\d+)\]\s*([^\[]+)/g;
  const numerotes = [];
  let n;
  while ((n = regexNumerote.exec(texte)) !== null) {
    numerotes.push({ num: n[1], texte: n[2].trim() });
  }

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
          <h3 class="sources-title">${echapperHTML(tI18n("sources_liens_utiles", "Sources et liens utiles"))}</h3>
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
          <h3 class="sources-title">${echapperHTML(tI18n("sources_references", "Sources et références documentaires"))}</h3>
        </div>
        <ol class="article-sources-numbered">${itemsHtml}</ol>
      </div>`;
  }

  return null;
}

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
      return proteger(`<figure class="${figCls}"><img src="${absolutiserSrcImage(url)}" alt="${alt}" loading="lazy" class="${imgCls}" onerror="this.onerror=null;this.src='/images/logo.webp'">${legende}</figure>`);
    })
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label, url) =>
      proteger(`<a href="${url}" target="_blank" rel="noopener" class="article-link">${label} <span class="ext-icon" aria-hidden="true">↗</span></a>`)
    )
    .replace(/\*\*\s*([^*]+?)\s*\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^\*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/==([^=]+)==/g, '<mark class="article-highlight">$1</mark>');

  jetons.forEach((html, i) => {
    resultat = resultat.replace(`@@EDUCAPSY_JETON_${i}@@`, () => html);
  });
  return resultat;
}

function rendreContenuArticle(contenu) {
  if (!contenu || !contenu.length) {
    return "<p><em>Cet article n'a pas encore de contenu.</em></p>";
  }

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

    // Normalisation précoce des listes malformées type "** **Texte : **" ou "*** Texte : **"
    if (/^\*\*\s+\*\*/.test(t)) {
      t = "* **" + t.replace(/^\*\*\s+\*\*/, "");
    } else if (/^\*\*\*\s+/.test(t)) {
      t = "* **" + t.replace(/^\*\*\*\s+/, "");
    }

    // 1. Carousel
    if (t.startsWith("!carousel")) {
      viderListe();
      blocs.push(formaterCarousel(t));
      continue;
    }

    // 2. Vidéo YouTube
    if (t.startsWith("![youtube](")) {
      viderListe();
      const match = t.match(/!\[youtube\]\((https?:\/\/(?:www\.)?(?:youtube\.com\/watch\?v=|youtu\.be\/)([^\s)]+))\)/);
      if (match && match[2]) {
        const cleanId = match[2].split("?")[0].split("&")[0];
        blocs.push(`<div class="video-container"><iframe src="https://www.youtube-nocookie.com/embed/${cleanId}" title="Vidéo YouTube" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe></div>`);
      }
      continue;
    }

    // 3. Image figure autonome
    const imageSeuleMatch = t.match(/^!\[([^\]]*)\]\(((?:https?:\/\/|images\/|\.?\/)[^\s)]+)\)$/);
    if (imageSeuleMatch) {
      viderListe();
      const alt = imageSeuleMatch[1] || "";
      const url = imageSeuleMatch[2];
      const estSvg = /\.svg(?:[?#].*)?$/i.test(url);
      const figCls = estSvg ? "article-inline-figure article-svg-figure" : "article-inline-figure";
      const imgCls = estSvg ? "article-inline-image article-inline-svg" : "article-inline-image";
      const legende = !estSvg && alt ? `<figcaption class="article-inline-caption">${alt}</figcaption>` : "";
      blocs.push(`<figure class="${figCls}"><img src="${absolutiserSrcImage(url)}" alt="${alt}" loading="lazy" class="${imgCls}" onerror="this.onerror=null;this.src='/images/logo.webp'">${legende}</figure>`);
      continue;
    }

    // 4. Sources et références (blocs spéciaux souvent agglomérés)
    const sourcesHtml = parserSources(t);
    if (sourcesHtml) {
      viderListe();
      blocs.push(sourcesHtml);
      continue;
    }

    // 5. Titre de section ##
    if (t.startsWith("## ")) {
      viderListe();
      const titreSousSection = t.replace(/^##\s*/, "").trim();
      blocs.push(`<h2 class="article-subtitle">${titreSousSection}</h2>`);
      continue;
    }

    // 6. Sous-titre ###
    if (t.startsWith("### ")) {
      viderListe();
      const titreSousSection = t.replace(/^###\s*/, "").trim();
      blocs.push(`<h3 class="article-subtitle-h3">${titreSousSection}</h3>`);
      continue;
    }

    // 7. Citation blockquote >
    if (t.startsWith("> ")) {
      viderListe();
      const citation = t.replace(/^>\s*/, "").trim();
      blocs.push(`<blockquote class="article-quote">${formaterEnrichissementsEnLigne(citation)}</blockquote>`);
      continue;
    }

    // 8. Éléments de liste à puces (grouper les consécutifs dans un seul <ul>)
    if (t.startsWith("* ") || t.startsWith("- ") || t.startsWith("• ")) {
      const lignes = t.split("\n");
      lignes.forEach(l => {
        const itemPropre = l.replace(/^[\*\-•]\s+/, "").trim();
        if (itemPropre) bufferListe.push(itemPropre);
      });
      continue;
    }

    // 9. Paragraphe standard
    viderListe();
    blocs.push(`<p>${formaterEnrichissementsEnLigne(t)}</p>`);
  }

  viderListe();
  return blocs.join("\n");
}

/* Génère une pagination numérotée classique (saut direct possible
   vers n'importe quelle page, puisque tout est déjà en mémoire). */
function genererPaginationHTML(pageActuelle, totalPages) {
  if (totalPages <= 1) return "";
  let boutons = `<button type="button" class="pagination-btn" data-page="prev" ${pageActuelle === 1 ? "disabled" : ""} aria-label="${echapperHTML(tI18n("page_precedente", "Page précédente"))}">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    boutons += `<button type="button" class="pagination-btn ${i === pageActuelle ? "active" : ""}" data-page="${i}">${i}</button>`;
  }
  boutons += `<button type="button" class="pagination-btn" data-page="next" ${pageActuelle === totalPages ? "disabled" : ""} aria-label="${echapperHTML(tI18n("page_suivante", "Page suivante"))}">›</button>`;
  return `<nav class="pagination" aria-label="${echapperHTML(tI18n("pagination_articles", "Pagination des articles"))}">${boutons}</nav>`;
}

/* ---------- Accès Firestore (Hybride SDK + Secours REST) ---------- */

function parserDocumentFirestoreRest(doc) {
  if (!doc) return null;
  const id = doc.name ? doc.name.split("/").pop() : "";
  const data = { id };
  if (doc.fields) {
    for (const [cle, val] of Object.entries(doc.fields)) {
      if (val.stringValue !== undefined) data[cle] = val.stringValue;
      else if (val.booleanValue !== undefined) data[cle] = val.booleanValue;
      else if (val.integerValue !== undefined) data[cle] = parseInt(val.integerValue, 10);
      else if (val.doubleValue !== undefined) data[cle] = parseFloat(val.doubleValue);
      else if (val.timestampValue !== undefined) data[cle] = val.timestampValue;
      else if (val.arrayValue !== undefined) {
        data[cle] = (val.arrayValue.values || []).map(v => v.stringValue ?? v.integerValue ?? v);
      } else if (val.nullValue !== undefined) {
        data[cle] = null;
      } else {
        data[cle] = val;
      }
    }
  }
  return normaliserArticle(data);
}

async function chargerArticlesViaRest() {
  try {
    const res = await fetch("https://firestore.googleapis.com/v1/projects/educa-psy/databases/(default)/documents/articles");
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.documents || !Array.isArray(json.documents)) return [];
    const liste = json.documents.map(parserDocumentFirestoreRest).filter(Boolean);
    liste.sort((a, b) => {
      const da = new Date(a.date || 0).getTime();
      const db = new Date(b.date || 0).getTime();
      return db - da;
    });
    return liste;
  } catch (e) {
    return null;
  }
}

async function chargerArticleParIdViaRest(id) {
  try {
    const res = await fetch(`https://firestore.googleapis.com/v1/projects/educa-psy/databases/(default)/documents/articles/${encodeURIComponent(id)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return parserDocumentFirestoreRest(json);
  } catch (e) {
    return null;
  }
}

function fusionnerArticlesAvecCatalogue(listeFirestore) {
  const firestoreValide = (Array.isArray(listeFirestore) ? listeFirestore : [])
    .filter(a => a && !ARTICLES_REMPLACES_IDS.has(a.id))
    .map(normaliserArticle);

  const titresPresents = new Set(
    firestoreValide.map(a => retirerAccents((a.titre || "").toLowerCase()).trim()).filter(Boolean)
  );
  const idsPresents = new Set(firestoreValide.map(a => a.id));

  const ajoutsLocaux = ARTICLES_PUBLIES_LOCAUX
    .filter(loc => {
      const titreNorm = retirerAccents((loc.titre || "").toLowerCase()).trim();
      return !idsPresents.has(loc.id) && (!titreNorm || !titresPresents.has(titreNorm));
    })
    .map(normaliserArticle);

  const fusion = [...ajoutsLocaux, ...firestoreValide];
  fusion.sort((a, b) => {
    const da = a.date && a.date.toDate ? a.date.toDate().getTime() : new Date(a.date || 0).getTime();
    const db = b.date && b.date.toDate ? b.date.toDate().getTime() : new Date(b.date || 0).getTime();
    return db - da;
  });
  return fusion;
}

/* Un seul chargement, mis en cache pour le reste de la session.
   Avec course ultra-rapide entre l'API REST HTTP (~130ms) et le SDK Firestore,
   garantissant un affichage instantané et éliminant tout blocage ou écran vide. */
export async function chargerArticles() {
  if (cacheArticles && cacheArticles.length > 0) return cacheArticles;
  if (!promesseChargement) {
    promesseChargement = (async () => {
      // 1. Tente REST et SDK en parallèle (avec timeout court sur SDK pour ne pas bloquer)
      const promesseRest = chargerArticlesViaRest();
      const promesseSdk = (async () => {
        try {
          const q = query(collection(db, "articles"), orderBy("date", "desc"));
          const snap = await Promise.race([
            getDocs(q),
            new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout SDK")), 1000))
          ]);
          return snap.docs.map(d => normaliserArticle({ id: d.id, ...d.data() }));
        } catch (_) {
          return null;
        }
      })();

      try {
        const premierResultat = await Promise.race([
          promesseRest.then(res => (res && res.length > 0 ? res : Promise.reject())),
          promesseSdk.then(res => (res && res.length > 0 ? res : Promise.reject()))
        ]);
        if (premierResultat && premierResultat.length > 0) {
          cacheArticles = fusionnerArticlesAvecCatalogue(premierResultat);
          // Hydrate discrètement en arrière-plan si le SDK termine ensuite
          promesseSdk.then(docs => {
            if (docs && docs.length > 0) cacheArticles = fusionnerArticlesAvecCatalogue(docs);
          }).catch(() => {});
          return cacheArticles;
        }
      } catch (_) {}

      // Secours direct si la course n'a pas répondu
      const secours = await promesseRest;
      if (secours && secours.length > 0) {
        cacheArticles = fusionnerArticlesAvecCatalogue(secours);
        return cacheArticles;
      }

      // Dernier recours via SDK
      try {
        const q = query(collection(db, "articles"), orderBy("date", "desc"));
        const snap = await getDocs(q);
        cacheArticles = fusionnerArticlesAvecCatalogue(snap.docs.map(d => normaliserArticle({ id: d.id, ...d.data() })));
        return cacheArticles;
      } catch (err) {
        if (ARTICLES_PUBLIES_LOCAUX.length > 0) {
          cacheArticles = fusionnerArticlesAvecCatalogue([]);
          return cacheArticles;
        }
        promesseChargement = null;
        throw err;
      }
    })();
  }
  return promesseChargement.catch(err => {
    promesseChargement = null;
    throw err;
  });
}

export async function chargerArticleParId(id) {
  if (!id || ARTICLES_REMPLACES_IDS.has(id)) return null;
  if (cacheArticles) {
    const trouve = cacheArticles.find(a => a.id === id);
    if (trouve) return trouve;
  }
  const articleLocal = ARTICLES_PUBLIES_LOCAUX.find(a => a.id === id);
  if (articleLocal) return normaliserArticle(articleLocal);

  // Course rapide entre le REST direct (~100ms) et le SDK
  try {
    const promesseRest = chargerArticleParIdViaRest(id);
    const promesseSdk = (async () => {
      try {
        const ref = doc(db, "articles", id);
        const snap = await Promise.race([
          getDoc(ref),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Timeout SDK")), 1000))
        ]);
        if (snap.exists()) return normaliserArticle({ id: snap.id, ...snap.data() });
      } catch (_) {}
      return null;
    })();

    const trouve = await Promise.race([
      promesseRest.then(r => (r ? r : Promise.reject())),
      promesseSdk.then(r => (r ? r : Promise.reject()))
    ]).catch(() => null);

    if (trouve) return trouve;
    const secours = await promesseRest;
    if (secours) return secours;
  } catch (err) {}

  return await chargerArticleParIdViaRest(id);
}

async function chargerArticlesSimilaires(categorie, idAExclure, max = 2, idsPrioritaires = []) {
  const tous = await chargerArticles();
  if (!tous || !tous.length) return [];
  const selection = [];
  if (Array.isArray(idsPrioritaires) && idsPrioritaires.length) {
    idsPrioritaires.forEach(pid => {
      const match = tous.find(a => a.id === pid && a.id !== idAExclure);
      if (match && !selection.some(s => s.id === match.id)) {
        selection.push(match);
      }
    });
  }
  const memesCat = tous.filter(
    a => a.id !== idAExclure && !selection.some(s => s.id === a.id) && correspondCategorie(a.categorie, categorie)
  );
  for (const a of memesCat) {
    if (selection.length >= max) break;
    selection.push(a);
  }
  const autres = tous.filter(
    a => a.id !== idAExclure && !selection.some(s => s.id === a.id)
  );
  for (const a of autres) {
    if (selection.length >= max) break;
    selection.push(a);
  }
  return selection.slice(0, max);
}

/* Squelette d'une carte d'article, affiché pendant le chargement
   pour un rendu plus soigné qu'un simple texte "Chargement…". */
function squeletteCarteHTML() {
  return `
    <div class="article-card squelette-carte" aria-hidden="true">
      <div class="squelette squelette-image"></div>
      <div class="squelette squelette-ligne tag"></div>
      <div class="squelette squelette-ligne titre"></div>
      <div class="squelette squelette-ligne"></div>
      <div class="squelette squelette-ligne court"></div>
    </div>`;
}

function squelettesGrilleHTML(n = 6) {
  return Array.from({ length: n }).map(squeletteCarteHTML).join("");
}

/* Squelette de la page d'un article (titre, méta, image, paragraphes). */
function squeletteArticlePageHTML() {
  return `
    <div class="squelette-article-page" aria-hidden="true">
      <div class="squelette squelette-breadcrumb"></div>
      <div class="squelette squelette-ligne tag"></div>
      <div class="squelette squelette-titre-page"></div>
      <div class="squelette squelette-meta"></div>
      <div class="squelette squelette-image-hero"></div>
      <div class="squelette squelette-paragraphe"></div>
      <div class="squelette squelette-paragraphe"></div>
      <div class="squelette squelette-paragraphe court"></div>
    </div>`;
}

/* ---------- Composants de navigation Fil d'Ariane (Breadcrumbs) ---------- */

function genererFilArianeArticleHTML(article, titre) {
  const langue = langueActuelle();
  const labelAccueil = tI18n("nav_accueil", "Accueil");
  const labelArticles = tI18n("nav_articles", "Articles");
  const labelFilAriane = tI18n("breadcrumb_label", "Fil d'Ariane");
  const titreTexte = titre || article.titre || "";
  const categorie = (article.categorie || "").trim();
  const catLabel = libelleCategorieLocal(categorie);
  const accueilHref = langue === "fr" ? "/" : `/${langue}/`;
  const articlesHref = langue === "fr" ? "/articles.html" : `/${langue}/articles.html`;
  const siteUrl = "https://educa-psy.web.app";
  const urlActuelle = typeof window !== "undefined" ? window.location.href : `${siteUrl}/article.html?id=${article.id}`;

  const chevronSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;

  let position = 1;
  let itemsHtml = `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="${accueilHref}" itemprop="item">
        <span itemprop="name" data-i18n="nav_accueil">${echapperHTML(labelAccueil)}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="${articlesHref}" itemprop="item">
        <span itemprop="name" data-i18n="nav_articles">${echapperHTML(labelArticles)}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>`;

  if (categorie) {
    itemsHtml += `
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="${articlesHref}?cat=${encodeURIComponent(categorie)}" itemprop="item">
        <span itemprop="name">${echapperHTML(catLabel)}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>`;
  }

  const titreEchappeAttr = echapperHTML(titreTexte);
  const titreEchappeContenu = echapperHTML(titreTexte);

  itemsHtml += `
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name" title="${titreEchappeAttr}">${titreEchappeContenu}</span>
      <link itemprop="item" href="${echapperHTML(urlActuelle)}">
      <meta itemprop="position" content="${position}">
    </li>`;

  return `
    <nav class="breadcrumb-nav" aria-label="${echapperHTML(labelFilAriane)}">
      <ol class="breadcrumb-list" itemscope itemtype="https://schema.org/BreadcrumbList">
        ${itemsHtml}
      </ol>
    </nav>`;
}

function mettreAJourFilArianeArticles(catActuelle) {
  const container = document.getElementById("breadcrumb-articles-container");
  if (!container) return;

  const langue = langueActuelle();
  const labelAccueil = tI18n("nav_accueil", "Accueil");
  const labelArticles = tI18n("nav_articles", "Articles");
  const accueilHref = langue === "fr" ? "/" : `/${langue}/`;
  const articlesHref = langue === "fr" ? "/articles.html" : `/${langue}/articles.html`;
  const siteUrl = "https://educa-psy.web.app";
  const baseUrl = langue === "fr" ? siteUrl : `${siteUrl}/${langue}`;
  const chevronSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;

  let itemsHtml = `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="${accueilHref}" itemprop="item">
        <span itemprop="name" data-i18n="nav_accueil">${echapperHTML(labelAccueil)}</span>
      </a>
      <meta itemprop="position" content="1">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>`;

  const estFiltreCat = catActuelle && catActuelle !== "Tous";

  if (!estFiltreCat) {
    itemsHtml += `
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name" data-i18n="nav_articles">${echapperHTML(labelArticles)}</span>
      <link itemprop="item" href="${baseUrl}/articles.html">
      <meta itemprop="position" content="2">
    </li>`;
  } else {
    const catLabel = libelleCategorieLocal(catActuelle);
    itemsHtml += `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="${articlesHref}" itemprop="item">
        <span itemprop="name" data-i18n="nav_articles">${echapperHTML(labelArticles)}</span>
      </a>
      <meta itemprop="position" content="2">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name">${echapperHTML(catLabel)}</span>
      <link itemprop="item" href="${baseUrl}/articles.html?cat=${encodeURIComponent(catActuelle)}">
      <meta itemprop="position" content="3">
    </li>`;
  }

  container.innerHTML = `
    <ol class="breadcrumb-list" itemscope itemtype="https://schema.org/BreadcrumbList">
      ${itemsHtml}
    </ol>`;

  // Schema.org BreadcrumbList pour la page liste
  const ancien = document.getElementById("jsonld-breadcrumbs-liste");
  if (ancien) ancien.remove();

  const script = document.createElement("script");
  script.type = "application/ld+json";
  script.id = "jsonld-breadcrumbs-liste";

  const breadcrumbElements = [
    { "@type": "ListItem", "position": 1, "name": labelAccueil, "item": `${baseUrl}/` },
    { "@type": "ListItem", "position": 2, "name": labelArticles, "item": `${baseUrl}/articles.html` }
  ];
  if (estFiltreCat) {
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 3,
      "name": libelleCategorieLocal(catActuelle),
      "item": `${baseUrl}/articles.html?cat=${encodeURIComponent(catActuelle)}`
    });
  }

  script.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": breadcrumbElements
  });
  document.head.appendChild(script);
}

/* ---------- Aide de traduction auto asynchrone ---------- */

async function traduireArticlesListeSiBesoin(items, langue) {
  if (!langue || langue === "fr" || !window.EducaPsyI18n || typeof window.EducaPsyI18n.traduireTexteAuto !== "function") {
    return false;
  }
  const cibles = (items || []).filter(a =>
    (a.titre && !a[`titre_${langue}`]) ||
    (a.resume && !a[`resume_${langue}`])
  );
  if (!cibles.length) return false;

  let modifie = false;
  await Promise.all(cibles.map(async (a) => {
    const taches = [];
    if (a.titre && !a[`titre_${langue}`]) {
      taches.push(window.EducaPsyI18n.traduireTexteAuto(a.titre, langue, "fr").then(v => {
        if (v) { a[`titre_${langue}`] = v; modifie = true; }
      }));
    }
    if (a.resume && !a[`resume_${langue}`]) {
      taches.push(window.EducaPsyI18n.traduireTexteAuto(a.resume, langue, "fr").then(v => {
        if (v) { a[`resume_${langue}`] = v; modifie = true; }
      }));
    }
    await Promise.all(taches);
  }));
  return modifie;
}

async function traduireArticleDetailSiBesoin(article, langue) {
  if (!article || !langue || langue === "fr" || !window.EducaPsyI18n || typeof window.EducaPsyI18n.traduireTexteAuto !== "function") {
    return;
  }
  const taches = [];
  if (article.titre && !article[`titre_${langue}`]) {
    taches.push(window.EducaPsyI18n.traduireTexteAuto(article.titre, langue, "fr").then(v => {
      if (v) article[`titre_${langue}`] = v;
    }));
  }
  if (article.resume && !article[`resume_${langue}`]) {
    taches.push(window.EducaPsyI18n.traduireTexteAuto(article.resume, langue, "fr").then(v => {
      if (v) article[`resume_${langue}`] = v;
    }));
  }
  if (article.contenu && !article[`contenu_${langue}`] && typeof window.EducaPsyI18n.traduireBlocsAuto === "function") {
    const blocs = Array.isArray(article.contenu)
      ? article.contenu
      : String(article.contenu).split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
    taches.push(window.EducaPsyI18n.traduireBlocsAuto(blocs, langue, "fr").then(traduits => {
      if (Array.isArray(traduits) && traduits.length) article[`contenu_${langue}`] = traduits;
    }));
  }
  await Promise.all(taches);
}

/* ---------- Gabarits HTML ---------- */

function carteArticleHTML(article, featured = false) {
  const langue = langueActuelle();
  const slug = slugifyCategorie(article.categorie || "");
  const catLabel = libelleCategorieLocal(article.categorie || "");
  const titre = champLocale(article, "titre", langue);
  const resume = champLocale(article, "resume", langue);
  const hrefArticle = urlArticleCanonique(article, langue);
  const imageUrl = absolutiserSrcImage(obtenirImageArticle(article));
  const estImageSvg = /\.svg(?:[?#].*)?$/i.test(imageUrl || "");
  const imgLoading = featured ? `fetchpriority="high" decoding="sync"` : `loading="lazy" decoding="async"`;
  const auteurNom = (article.auteur && article.auteur !== "Équipe Educa-Psy")
    ? article.auteur
    : tI18n("auteur_equipe", "Équipe Educa-Psy");
  const lireArticle = tI18n("lire_article", "Lire l'article →");
  const image = imageUrl ? `
    <a href="${echapperHTML(hrefArticle)}" class="article-card-media${estImageSvg ? " article-card-media--svg" : ""}" aria-label="${echapperHTML(titre || "")}">
      <img class="article-card-image" src="${echapperHTML(imageUrl)}" alt="${echapperHTML(titre || "")}" ${imgLoading} width="1280" height="720" onerror="this.onerror=null;this.src='/images/logo.webp'">
    </a>` : "";
  const auteurHtml = estAuteurStanley(article.auteur)
    ? `<a href="${echapperHTML(urlAuteurStanley(langue))}" class="author-meta-link">${echapperHTML(auteurNom)}</a>`
    : echapperHTML(auteurNom);
  return `
    <article class="article-card ${featured ? "article-card--featured" : ""} cat-${slug}">
      ${image}
      <span class="tag tag-${slug}">${echapperHTML(catLabel)}</span>
      <h2 class="article-card-title"><a href="${echapperHTML(hrefArticle)}">${echapperHTML(titre) || "(sans titre)"}</a></h2>
      <p class="article-card-resume">${echapperHTML(resume || "")}</p>
      <div class="article-card-meta">${miniatureAuteurCarteHTML(article.auteur)}<span>${auteurHtml} · ${echapperHTML(formaterDateFirestore(article.date, langue))}</span></div>
      <a class="read-more" href="${echapperHTML(hrefArticle)}">${echapperHTML(lireArticle)}</a>
    </article>`;
}

function articleIntrouvableHTML() {
  const langue = langueActuelle();
  const accueilHref = langue === "fr" ? "/" : `/${langue}/`;
  return `
    <div class="article-not-found">
      <h1>${echapperHTML(tI18n("article_introuvable_titre", "Article introuvable"))}</h1>
      <p>${echapperHTML(tI18n("article_introuvable_texte", "L'article que vous cherchez n'existe pas ou a été déplacé."))}</p>
      <a class="btn btn-primary" href="${accueilHref}">${echapperHTML(tI18n("retour_accueil", "← Retour à l'accueil"))}</a>
    </div>`;
}

function erreurChargementHTML() {
  return `<p class="empty-msg">${echapperHTML(tI18n("erreur_chargement_articles", "Impossible de charger les articles pour le moment. Vérifiez la configuration de votre base de données."))}</p>`;
}

/* ---------- Page d'accueil (aperçu minimal) ---------- */

let tokenAccueilArticles = 0;

async function initAccueilFirebase() {
  const zoneRecents = document.getElementById("articles-recents");
  if (!zoneRecents) return; // pas sur la page d'accueil
  const token = ++tokenAccueilArticles;
  const langue = langueActuelle();

  const zoneFeatured = document.getElementById("featured-article");
  if (zoneFeatured && !zoneFeatured.children.length) {
    zoneFeatured.innerHTML = squeletteCarteHTML();
  }
  if (!zoneRecents.querySelector(".article-card:not(.squelette-carte)")) {
    zoneRecents.innerHTML = squelettesGrilleHTML(NB_RECENTS_ACCUEIL);
  }

  let tous;
  try {
    tous = await chargerArticles();
    if (token !== tokenAccueilArticles) return;
  } catch (err) {
    console.error("Erreur Firestore (chargerArticles) :", err);
    if (!zoneRecents.querySelector(".article-card:not(.squelette-carte)")) {
      zoneRecents.innerHTML = erreurChargementHTML();
    }
    return;
  }

  if (!tous.length) {
    if (zoneFeatured) zoneFeatured.innerHTML = "";
    zoneRecents.innerHTML = `<p class="empty-msg">${echapperHTML(tI18n("aucun_article", "Aucun article publié pour le moment."))}</p>`;
    return;
  }

  const premier = tous.find(a => a.aLaUne === true) || tous[0];
  const recents = tous.filter(a => a.id !== premier.id).slice(0, NB_RECENTS_ACCUEIL);

  if (zoneFeatured) zoneFeatured.innerHTML = carteArticleHTML(premier, true);
  zoneRecents.innerHTML = recents.map(a => carteArticleHTML(a)).join("")
    || `<p class="empty-msg">${echapperHTML(tI18n("aucun_autre_article", "Aucun autre article pour le moment."))}</p>`;
  majLiensLocalises(langue);

  if (await traduireArticlesListeSiBesoin([premier, ...recents], langue)) {
    if (token === tokenAccueilArticles && langueActuelle() === langue) {
      if (zoneFeatured) zoneFeatured.innerHTML = carteArticleHTML(premier, true);
      zoneRecents.innerHTML = recents.map(a => carteArticleHTML(a)).join("")
        || `<p class="empty-msg">${echapperHTML(tI18n("aucun_autre_article", "Aucun autre article pour le moment."))}</p>`;
      majLiensLocalises(langue);
    }
  }
}

/* ---------- Page articles.html (liste complète, pagination instantanée) ---------- */

let tokenListeArticles = 0;
let listenersListeArticlesInit = false;

async function initArticlesListePage() {
  const grille = document.getElementById("articles-grid");
  if (!grille) return; // pas sur la page articles.html
  const token = ++tokenListeArticles;

  if (!grille.querySelector(".article-card:not(.squelette-carte)")) {
    grille.innerHTML = squelettesGrilleHTML(TAILLE_PAGE_ARTICLES);
  }

  let tous;
  try {
    tous = await chargerArticles();
    if (token !== tokenListeArticles) return;
  } catch (err) {
    console.error("Erreur Firestore (chargerArticles) :", err);
    if (!grille.querySelector(".article-card:not(.squelette-carte)")) {
      grille.innerHTML = erreurChargementHTML();
    }
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const catBrut = params.get("cat");
  let catActuelle = !catBrut || retirerAccents(catBrut.toLowerCase()).trim() === "tous"
    ? "Tous"
    : normaliserCategorieArticle(catBrut);
  const champRecherche = document.getElementById("recherche-articles");
  let rechercheActuelle = champRecherche && champRecherche.value ? champRecherche.value.trim() : "";
  let pageActuelle = 1;

  function zonePagination() {
    let zone = document.getElementById("pagination-articles");
    if (!zone) {
      zone = document.createElement("div");
      zone.id = "pagination-articles";
      grille.insertAdjacentElement("afterend", zone);
    }
    return zone;
  }

  async function afficher(avecTraductionAuto = true) {
    const langue = langueActuelle();
    mettreAJourFilArianeArticles(catActuelle);
    let filtres = correspondCategorie("Tous", catActuelle) || catActuelle === "Tous"
      ? tous
      : tous.filter(a => correspondCategorie(a.categorie, catActuelle));

    if (rechercheActuelle) {
      const q = retirerAccents(rechercheActuelle.toLowerCase());
      filtres = filtres.filter(a =>
        retirerAccents([
          a.titre, a.titre_en, a.titre_ht, a.titre_es,
          a.resume, a.resume_en, a.resume_ht, a.resume_es
        ].filter(Boolean).join(" ").toLowerCase()).includes(q));
    }

    const totalPages = Math.max(1, Math.ceil(filtres.length / TAILLE_PAGE_ARTICLES));
    if (pageActuelle > totalPages) pageActuelle = totalPages;

    const debut = (pageActuelle - 1) * TAILLE_PAGE_ARTICLES;
    const visibles = filtres.slice(debut, debut + TAILLE_PAGE_ARTICLES);

    grille.innerHTML = visibles.map(a => carteArticleHTML(a)).join("")
      || `<p class="empty-msg">${echapperHTML(tI18n("aucun_article_filtre", "Aucun article ne correspond pour l'instant — essayez une autre recherche ou une autre rubrique."))}</p>`;
    majLiensLocalises(langue);

    zonePagination().innerHTML = genererPaginationHTML(pageActuelle, totalPages);
    zonePagination().querySelectorAll(".pagination-btn").forEach(bouton => {
      bouton.addEventListener("click", () => {
        const val = bouton.dataset.page;
        if (val === "prev") pageActuelle = Math.max(1, pageActuelle - 1);
        else if (val === "next") pageActuelle = Math.min(totalPages, pageActuelle + 1);
        else pageActuelle = parseInt(val, 10);
        afficher();
        grille.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    if (avecTraductionAuto && visibles.length) {
      if (await traduireArticlesListeSiBesoin(visibles, langue)) {
        if (token === tokenListeArticles && langueActuelle() === langue) {
          afficher(false);
        }
      }
    }
  }

  const onglets = document.querySelectorAll(".filter-tab[data-cat]");
  onglets.forEach(onglet => {
    onglet.classList.toggle("active", correspondCategorie(onglet.dataset.cat, catActuelle));
  });

  if (!listenersListeArticlesInit) {
    listenersListeArticlesInit = true;
    onglets.forEach(onglet => {
      onglet.addEventListener("click", () => {
        onglets.forEach(o => o.classList.remove("active"));
        onglet.classList.add("active");
        catActuelle = onglet.dataset.cat;
        pageActuelle = 1;
        const url = new URL(window.location.href);
        if (catActuelle === "Tous") url.searchParams.delete("cat");
        else url.searchParams.set("cat", catActuelle);
        window.history.replaceState({}, "", url);
        afficher();
      });
    });

    if (champRecherche) {
      champRecherche.addEventListener("input", () => {
        rechercheActuelle = champRecherche.value.trim();
        pageActuelle = 1;
        afficher();
      });

      if (window.location.hash === "#recherche-articles" || rechercheActuelle) {
        setTimeout(() => {
          champRecherche.focus();
          champRecherche.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 150);
      }
    }
  }

  afficher();
}

/* ---------- Optimisations SEO, Open Graph & Schema NewsArticle ---------- */

function resoudreImageRasterSeo(article) {
  const siteUrl = "https://educa-psy.web.app";
  const img = (article && article.image) || "";
  if (!img || /\.svg(?:[?#].*)?$/i.test(img)) {
    return {
      url: `${siteUrl}/og-image.png`,
      width: 1200,
      height: 630
    };
  }
  const url = /^https?:\/\//i.test(img) ? img : `${siteUrl}/${img.replace(/^\.?\//, "")}`;
  return {
    url,
    width: (article && article.imageWidth) || 1200,
    height: (article && article.imageHeight) || 630
  };
}

function definirOuCreerMeta(attrNom, attrVal, content) {
  if (!content) return;
  let el = document.querySelector(`meta[${attrNom}="${attrVal}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attrNom, attrVal);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function mettreAJourMetaTags(article, titre, resume) {
  const siteUrl = "https://educa-psy.web.app";
  const langue = langueActuelle();
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("id") || article.id || "";
  const urlArticle = article.urlStatique
    ? `${siteUrl}${urlArticleCanonique(article, langue)}`
    : (id ? `${siteUrl}/article.html?id=${encodeURIComponent(id)}${langue !== "fr" ? `&lang=${encodeURIComponent(langue)}` : ""}` : `${siteUrl}/article.html`);
  const imageSeo = resoudreImageRasterSeo(article);
  const d = article.date && article.date.toDate ? article.date.toDate() : new Date(article.date || Date.now());
  const dateIso = !isNaN(d.getTime()) ? d.toISOString() : new Date().toISOString();
  const dateModifIso = article.dateModif ? new Date(article.dateModif).toISOString() : dateIso;

  definirOuCreerMeta("name", "description", resume);
  definirOuCreerMeta("name", "news_keywords", article.motsCles || `${article.categorie || "Psychologie"}, Educa-Psy`);

  definirOuCreerMeta("property", "og:title", `${titre} — Educa-Psy`);
  definirOuCreerMeta("property", "og:description", resume);
  definirOuCreerMeta("property", "og:image", imageSeo.url);
  definirOuCreerMeta("property", "og:image:width", String(imageSeo.width));
  definirOuCreerMeta("property", "og:image:height", String(imageSeo.height));
  definirOuCreerMeta("property", "og:url", urlArticle);
  definirOuCreerMeta("property", "article:published_time", dateIso);
  definirOuCreerMeta("property", "article:modified_time", dateModifIso);
  definirOuCreerMeta("property", "article:section", article.categorie || "Psychologie");
  definirOuCreerMeta("property", "article:author", article.auteur || "Stanley Mazile");

  definirOuCreerMeta("name", "twitter:title", `${titre} — Educa-Psy`);
  definirOuCreerMeta("name", "twitter:description", resume);
  definirOuCreerMeta("name", "twitter:image", imageSeo.url);

  let canonicalLink = document.querySelector('link[rel="canonical"]');
  if (canonicalLink) {
    canonicalLink.setAttribute("href", urlArticle);
  }
}

function injecterDonneesStructurees(article, titre, resume, contenu = []) {
  const ancien = document.getElementById("jsonld-article");
  if (ancien) ancien.remove();

  const d = article.date && article.date.toDate ? article.date.toDate() : new Date(article.date || Date.now());
  const dateIso = !isNaN(d.getTime()) ? d.toISOString() : new Date().toISOString();
  const siteUrl = "https://educa-psy.web.app";
  const langue = langueActuelle();
  const baseUrl = langue === "fr" ? siteUrl : `${siteUrl}/${langue}`;
  const urlArticle = article.urlStatique
    ? `${siteUrl}${urlArticleCanonique(article, langue)}`
    : window.location.href;
  const categorie = (article.categorie || "").trim();
  const catLabel = libelleCategorieLocal(categorie);
  const imageSeo = resoudreImageRasterSeo(article);
  const auteurNom = (article.auteur && article.auteur !== "Équipe Educa-Psy")
    ? article.auteur
    : tI18n("auteur_equipe", "Équipe Educa-Psy");
  const motsTotal = Array.isArray(contenu)
    ? contenu.filter(b => typeof b === "string").join(" ").split(/\s+/).filter(Boolean).length
    : 0;

  const breadcrumbElements = [
    {
      "@type": "ListItem",
      "position": 1,
      "name": tI18n("nav_accueil", "Accueil"),
      "item": `${baseUrl}/`
    },
    {
      "@type": "ListItem",
      "position": 2,
      "name": tI18n("nav_articles", "Articles"),
      "item": `${baseUrl}/articles.html`
    }
  ];

  if (categorie) {
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 3,
      "name": catLabel,
      "item": `${baseUrl}/articles.html?cat=${encodeURIComponent(categorie)}`
    });
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 4,
      "name": titre || article.titre || "",
      "item": urlArticle
    });
  } else {
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 3,
      "name": titre || article.titre || "",
      "item": urlArticle
    });
  }

  const newsArticleObj = {
    "@type": "NewsArticle",
    "mainEntityOfPage": {
      "@type": "WebPage",
      "@id": urlArticle
    },
    "headline": titre || article.titre || "",
    "description": resume || article.resume || "",
    "image": [{
      "@type": "ImageObject",
      "url": imageSeo.url,
      "width": imageSeo.width,
      "height": imageSeo.height
    }],
    "datePublished": dateIso,
    "dateModified": article.dateModif ? new Date(article.dateModif).toISOString() : dateIso,
    "articleSection": categorie || "Psychologie",
    "inLanguage": langue,
    "isAccessibleForFree": true,
    "author": [{
      "@type": "Person",
      "name": auteurNom,
      "url": estAuteurStanley(article.auteur) ? `${baseUrl}/stanley-mazile.html` : `${siteUrl}/a-propos.html`,
      ...(estAuteurStanley(article.auteur) ? { "image": `${siteUrl}${PHOTO_AUTEUR_STANLEY}` } : {})
    }],
    "publisher": {
      "@type": "NewsMediaOrganization",
      "name": "Educa-Psy",
      "url": `${siteUrl}/`,
      "logo": {
        "@type": "ImageObject",
        "url": `${siteUrl}/logo.png`,
        "width": 640,
        "height": 640
      }
    }
  };
  if (article.motsCles) newsArticleObj.keywords = article.motsCles;
  if (motsTotal > 0) newsArticleObj.wordCount = motsTotal;

  const script = document.createElement("script");
  script.type = "application/ld+json";
  script.id = "jsonld-article";

  script.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      newsArticleObj,
      {
        "@type": "BreadcrumbList",
        "itemListElement": breadcrumbElements
      }
    ]
  });

  document.head.appendChild(script);
}

/* ---------- Page Article ---------- */

let tokenArticleDetail = 0;

async function initArticlePageFirebase() {
  const zone = document.getElementById("article-content");
  if (!zone) return;
  const token = ++tokenArticleDetail;
  const langue = langueActuelle();

  const params = new URLSearchParams(window.location.search);
  const id = params.get("id") || zone.dataset.articleId || "";

  if (!id) {
    definirOuCreerMeta("name", "robots", "noindex, nofollow");
    zone.innerHTML = articleIntrouvableHTML();
    document.title = `${tI18n("article_introuvable_titre", "Article introuvable")} — Educa-Psy`;
    return;
  }

  const estPreRendu = zone.dataset.prerendered === "1" && Boolean(zone.querySelector(".article-title"));

  if (!estPreRendu && !zone.querySelector(".article-title")) {
    zone.innerHTML = squeletteArticlePageHTML();
  }

  let article;
  try {
    article = await chargerArticleParId(id);
    if (token !== tokenArticleDetail) return;
  } catch (err) {
    console.error("Erreur Firestore (chargerArticleParId) :", err);
    if (!estPreRendu) zone.innerHTML = erreurChargementHTML();
    return;
  }

  if (!article) {
    if (!estPreRendu) {
      definirOuCreerMeta("name", "robots", "noindex, nofollow");
      zone.innerHTML = articleIntrouvableHTML();
      document.title = `${tI18n("article_introuvable_titre", "Article introuvable")} — Educa-Psy`;
    }
    return;
  }

  definirOuCreerMeta("name", "robots", "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1");

  const t = tI18n;
  const slug = slugifyCategorie(article.categorie || "");
  const garderStatique = estPreRendu && langue === LANGUE_CHEMIN_INITIAL && !zone.dataset.dynamique;

  if (!garderStatique && langue !== "fr") {
    await traduireArticleDetailSiBesoin(article, langue);
    if (token !== tokenArticleDetail) return;
  }

  const titre = champLocale(article, "titre", langue);
  const resume = champLocale(article, "resume", langue);

  let contenu = [];
  const brut = (langue !== "fr" && article[`contenu_${langue}`]) ? article[`contenu_${langue}`] : article.contenu;
  if (Array.isArray(brut)) {
    contenu = brut;
  } else if (typeof brut === "string" && brut.trim()) {
    contenu = brut.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  }

  if (!garderStatique) {
    zone.dataset.dynamique = "1";
    document.title = `${titre || article.titre} — Educa-Psy`;
    mettreAJourMetaTags(article, titre, resume);

    const tempsLecture = calculerTempsLecture(contenu);

    const imageUrl = obtenirImageArticle(article);
    const estHeroSvg = /\.svg(?:[?#].*)?$/i.test(imageUrl || "");
    const imageHero = imageUrl
      ? `<figure class="article-hero${estHeroSvg ? " article-hero--svg" : ""}">
          <img class="article-image" src="${echapperHTML(absolutiserSrcImage(imageUrl))}" alt="${echapperHTML(article.imageAlt || titre || "")}" fetchpriority="high" decoding="sync" width="1280" height="720" onerror="this.onerror=null;this.src='/images/logo.webp'">
         </figure>`
      : "";

    const dateObj = article.date && article.date.toDate ? article.date.toDate() : new Date(article.date);
    const dateIso = !isNaN(dateObj.getTime()) ? dateObj.toISOString() : "";
    const filArianeHtml = genererFilArianeArticleHTML(article, titre);
    const urlPage = window.location.href;
    const titreShare = titre || article.titre || "Educa-Psy";
    const urlEncodee = encodeURIComponent(urlPage);
    const texteEncode = encodeURIComponent(`${titreShare} — Educa-Psy`);
    const articlesHref = langue === "fr" ? "/articles.html" : `/${langue}/articles.html`;

    const catLibelle = libelleCategorieLocal(article.categorie || "Psychologie");

    const shareSectionHtml = `
      <div class="article-share-section">
        <span class="share-label">${echapperHTML(t("partager_article", "Partager cet article :"))}</span>
        <div class="share-buttons-group">
          <a class="share-action-btn share-whatsapp" href="https://api.whatsapp.com/send?text=${texteEncode}%20${urlEncodee}" target="_blank" rel="noopener" aria-label="Partager sur WhatsApp">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413z"/></svg>
            WhatsApp
          </a>
          <a class="share-action-btn share-facebook" href="https://www.facebook.com/sharer/sharer.php?u=${urlEncodee}" target="_blank" rel="noopener" aria-label="Partager sur Facebook">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
            Facebook
          </a>
          <a class="share-action-btn share-x" href="https://x.com/intent/tweet?text=${texteEncode}&url=${urlEncodee}&via=educapsyhaiti" target="_blank" rel="noopener" aria-label="Partager sur X">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
            X
          </a>
          <a class="share-action-btn share-linkedin" href="https://www.linkedin.com/sharing/share-offsite/?url=${urlEncodee}" target="_blank" rel="noopener" aria-label="Partager sur LinkedIn">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z"/><rect x="2" y="9" width="4" height="12"/><circle cx="4" cy="4" r="2"/></svg>
            LinkedIn
          </a>
          <button type="button" class="share-action-btn share-copy" id="btn-partager" aria-label="${echapperHTML(t("copier_lien", "Copier le lien"))}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            <span id="label-copier">${echapperHTML(t("copier_lien", "Copier le lien"))}</span>
          </button>
        </div>
      </div>`;

    const contactHref = langue && langue !== "fr" ? `/contact.html?lang=${encodeURIComponent(langue)}` : "/contact.html";
    const ctaSectionHtml = `
      <aside class="cta-box article-cta-box" aria-labelledby="article-cta-titre">
        <h2 id="article-cta-titre">${echapperHTML(t("cta_titre", "Besoin d'accompagnement ?"))}</h2>
        <p>${echapperHTML(t("cta_description", "Educa-Psy vous accompagne avec des services spécialisés adaptés à vos besoins :"))}</p>
        <ul class="cta-services-list">
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${echapperHTML(t("cta_service_psychologie", "Psychologie"))}</li>
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${echapperHTML(t("cta_service_education", "Éducation"))}</li>
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${echapperHTML(t("cta_service_accompagnement", "Accompagnement"))}</li>
        </ul>
        <a class="btn btn-primary" href="${contactHref}">${echapperHTML(t("cta_bouton_contact", "Contacter Educa-Psy →"))}</a>
      </aside>`;

    const nomAuteur = (article.auteur && article.auteur !== "Équipe Educa-Psy")
      ? article.auteur
      : t("auteur_equipe", "Équipe Educa-Psy");

    const chapeauHtml = resume
      ? `<div class="article-chapeau"><p>${echapperHTML(resume)}</p></div>`
      : "";

    zone.innerHTML = `
      <article class="single-article">
        ${filArianeHtml}

        <header class="article-header">
          <div class="article-kicker-wrap">
            <a href="${articlesHref}?cat=${encodeURIComponent(article.categorie || '')}" class="article-kicker cat-${slug}">
              <span class="kicker-dot"></span>
              ${echapperHTML(catLibelle)}
            </a>
          </div>

          <h1 class="article-title">${echapperHTML(titre || "")}</h1>

          ${chapeauHtml}

          <div class="article-meta-bar">
            ${estAuteurStanley(nomAuteur)
              ? `<a href="${echapperHTML(urlAuteurStanley(langue))}" class="article-author-badge article-author-link">
                  ${avatarAuteurHTML(nomAuteur)}
                  <div class="author-details">
                    <span class="author-name">${echapperHTML(nomAuteur)}</span>
                    <span class="author-role">${echapperHTML(t("auteur_role_pub", "Educa-Psy · Publication"))}</span>
                  </div>
                </a>`
              : `<div class="article-author-badge">
                  ${avatarAuteurHTML(nomAuteur)}
                  <div class="author-details">
                    <span class="author-name">${echapperHTML(nomAuteur)}</span>
                    <span class="author-role">${echapperHTML(t("auteur_role_pub", "Educa-Psy · Publication"))}</span>
                  </div>
                </div>`}
            <div class="article-meta-info">
              <a href="${articlesHref}?cat=${encodeURIComponent(article.categorie || '')}" class="tag tag-${slug} meta-category-badge">${echapperHTML(catLibelle)}</a>
              <span class="meta-separator" aria-hidden="true">·</span>
              <span class="article-date">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                <time datetime="${dateIso}">${echapperHTML(formaterDateFirestore(article.date, langue))}</time>
              </span>
              <span class="meta-separator" aria-hidden="true">·</span>
              <span class="article-readtime">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                ${echapperHTML(tempsLecture)}
              </span>
            </div>
          </div>
        </header>

        ${imageHero}

        <div class="article-body">
          ${rendreContenuArticle(contenu)}
        </div>

        ${shareSectionHtml}
        ${ctaSectionHtml}
      </article>`;

    initCarousels(zone);
    majLiensLocalises(langue);
  }

  // Gestion de la barre de progression de lecture
  const barreLecture = document.getElementById("reading-progress-bar");
  if (barreLecture && !barreLecture.dataset.init) {
    barreLecture.dataset.init = "1";
    const majBarre = () => {
      const scrollMax = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollMax > 0) {
        const pct = Math.min(100, Math.max(0, (window.scrollY / scrollMax) * 100));
        barreLecture.style.width = `${pct}%`;
      }
    };
    window.addEventListener("scroll", majBarre, { passive: true });
    majBarre();
  }

  async function copierDansPressePapier(texte) {
    try {
      if (typeof window !== "undefined" && window.focus) {
        window.focus();
      }
    } catch (_) {}

    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(texte);
        return true;
      } catch (_) {}
    }

    try {
      const zoneCopie = document.createElement("textarea");
      zoneCopie.value = texte;
      zoneCopie.setAttribute("readonly", "");
      zoneCopie.style.position = "fixed";
      zoneCopie.style.left = "-9999px";
      zoneCopie.style.top = "0";
      zoneCopie.style.opacity = "0";
      document.body.appendChild(zoneCopie);
      zoneCopie.focus();
      zoneCopie.select();
      const succes = document.execCommand("copy");
      document.body.removeChild(zoneCopie);
      if (succes) return true;
    } catch (_) {}

    return false;
  }

  const btnPartager = document.getElementById("btn-partager");
  const labelCopier = document.getElementById("label-copier");
  if (btnPartager && !btnPartager.dataset.init) {
    btnPartager.dataset.init = "1";
    btnPartager.addEventListener("click", async () => {
      const copieReussie = await copierDansPressePapier(window.location.href);
      if (labelCopier) {
        labelCopier.textContent = copieReussie ? t("lien_copie", "✓ Copié !") : t("lien_pret", "Lien prêt");
        setTimeout(() => { if (labelCopier) labelCopier.textContent = t("copier_lien", "Copier le lien"); }, 2200);
      }
    });
  }

  const zoneSimilaires = document.getElementById("articles-similaires");
  if (zoneSimilaires) {
    try {
      const similaires = await chargerArticlesSimilaires(
        article.categorie,
        article.id,
        2,
        article.articlesSimilairesIds || []
      );
      if (token !== tokenArticleDetail) return;
      if (similaires.length) {
        await traduireArticlesListeSiBesoin(similaires, langue);
        if (token !== tokenArticleDetail) return;
        zoneSimilaires.innerHTML = `
          <h3>${echapperHTML(t("articles_similaires", "Articles similaires"))}</h3>
          <div class="articles-grid articles-grid--compact">
            ${similaires.map(a => carteArticleHTML(a)).join("")}
          </div>`;
        majLiensLocalises(langue);
      }
    } catch (err) {
      console.error("Erreur Firestore (articles similaires) :", err);
    }
  }

  if (!garderStatique) {
    injecterDonneesStructurees(article, titre, resume, contenu);
  }
}

/* ---------- Page Profil Auteur (stanley-mazile.html) ---------- */

let tokenAuthorPage = 0;
let listenersAuthorInit = false;

async function initAuthorProfilePage() {
  const grille = document.getElementById("author-articles-grid");
  if (!grille) return;
  const token = ++tokenAuthorPage;
  const section = document.getElementById("author-profile-section");
  const cibleAuteur = (section && section.dataset.authorName) || "Stanley Mazile";
  const estAuteurCible = (nom) => estAuteurStanley(cibleAuteur)
    ? estAuteurStanley(nom)
    : String(nom || "").toLowerCase().includes(cibleAuteur.toLowerCase());

  if (!grille.querySelector(".article-card:not(.squelette-carte)")) {
    grille.innerHTML = squelettesGrilleHTML(6);
  }

  let tous;
  try {
    tous = await chargerArticles();
    if (token !== tokenAuthorPage) return;
  } catch (err) {
    console.error("Erreur Firestore (author articles) :", err);
    if (!grille.querySelector(".article-card:not(.squelette-carte)")) {
      grille.innerHTML = erreurChargementHTML();
    }
    return;
  }

  const articlesAuteur = tous.filter(a => estAuteurCible(a.auteur));
  const compteurEl = document.getElementById("author-articles-count");
  if (compteurEl) compteurEl.textContent = String(articlesAuteur.length);

  let catActuelle = "Tous";
  const boutons = document.querySelectorAll(".filter-tab[data-author-cat]");
  const actifBtn = document.querySelector(".filter-tab[data-author-cat].active");
  if (actifBtn && actifBtn.dataset.authorCat) {
    catActuelle = actifBtn.dataset.authorCat;
  }

  async function afficher(avecTraductionAuto = true) {
    const langue = langueActuelle();
    const filtres = catActuelle === "Tous"
      ? articlesAuteur
      : articlesAuteur.filter(a => correspondCategorie(a.categorie, catActuelle));

    grille.innerHTML = filtres.map(a => carteArticleHTML(a)).join("")
      || `<p class="empty-msg">${echapperHTML(tI18n("aucun_article_filtre", "Aucun article ne correspond pour l'instant."))}</p>`;
    majLiensLocalises(langue);

    if (avecTraductionAuto && filtres.length) {
      if (await traduireArticlesListeSiBesoin(filtres, langue)) {
        if (token === tokenAuthorPage && langueActuelle() === langue) {
          afficher(false);
        }
      }
    }
  }

  if (!listenersAuthorInit) {
    listenersAuthorInit = true;
    boutons.forEach(btn => {
      btn.addEventListener("click", () => {
        boutons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        catActuelle = btn.dataset.authorCat || "Tous";
        afficher();
      });
    });
  }

  afficher();
}

/* ---------- Lancement ---------- */

function rechargerContenu() {
  if (document.getElementById("articles-recents")) {
    initAccueilFirebase();
  }
  if (document.getElementById("articles-grid")) {
    initArticlesListePage();
  }
  if (document.getElementById("article-content")) {
    initArticlePageFirebase();
  }
  if (document.getElementById("author-articles-grid")) {
    initAuthorProfilePage();
  }
}

window.addEventListener("educapsy-langue-changee", rechargerContenu);

document.addEventListener("DOMContentLoaded", () => {
  rechargerContenu();
});

