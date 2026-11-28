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

function champLocale(article, champ, langue) {
  if (!langue || langue === "fr") return article[champ] || "";
  return article[`${champ}_${langue}`] || article[champ] || "";
}

function formaterDateFirestore(valeur) {
  if (!valeur) return "";
  const d = valeur.toDate ? valeur.toDate() : new Date(valeur);
  if (isNaN(d.getTime())) return "";
  return `${d.getUTCDate()} ${MOIS_FR[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function retirerAccents(texte) {
  return texte.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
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

const ARTICLES_REMPLACES_IDS = new Set([
  "prSpdLauQLcV0dTtbkZg", // Ancien article du 30 août remplacé par l'article sur les biais psychologiques
  "7tN49aVMYojupjgakbFx", // Ancien article du 1er septembre (Google AI Studio) remplacé par l'article Psychologie sur GTA 6
  "154FNePdwLYBkVisiAHC", // Ancien article archivé
  "rjPnqv3hl8FPCvoytPp1", // Ancien article archivé
  "yfiwSpHNVTyrUKguSHkn", // Ancien article archivé
  "cyu8VawYtQoQv9TG1CTZ", // Ancien article archivé
  "QEs26nevr56n4DcEqDLU"  // Ancien article archivé
]);

function urlArticleCanonique(article) {
  if (article && article.urlStatique) return article.urlStatique;
  return `article.html?id=${article ? article.id : ""}`;
}

const PHOTO_AUTEUR_STANLEY = "/images/stanley-mazile.webp";

function estAuteurStanley(nomAuteur) {
  return /stanley\s+mazile/i.test(nomAuteur || "");
}

function avatarAuteurHTML(nomAuteur) {
  const nom = nomAuteur || "Équipe Educa-Psy";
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
  return `<span class="author-avatar">${initiales}</span>`;
}

function miniatureAuteurCarteHTML(nomAuteur) {
  if (!estAuteurStanley(nomAuteur)) return "";
  return `<img class="article-card-author-thumb" src="${PHOTO_AUTEUR_STANLEY}" alt="Stanley Mazile" width="22" height="22" loading="lazy" decoding="async">`;
}

const ARTICLES_PUBLIES_LOCAUX = [
  {
    id: "estime-de-soi-adolescents-seidah",
    urlStatique: "estime-de-soi-adolescents.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T18:20:00Z",
    dateModif: "2026-11-28T18:20:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a3/Group_photograph_of_high_school_students_at_Dongshan_River_Water_Park_circa_1997.jpg/1280px-Group_photograph_of_high_school_students_at_Dongshan_River_Water_Park_circa_1997.jpg",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Un groupe de lycéens lors d'une sortie scolaire à Taïwan, vers 1997 (CC BY 2.0 / Hao-wei Hsu, via Wikimedia Commons)",
    articlesSimilairesIds: ["sante-mentale-adolescents-oms", "etat-esprit-croissance-eleves-sisk"],
    motsCles: "estime de soi, adolescence, perceptions de soi, filles et garçons, psychologie du développement, compétence scolaire, revue Enfance, Cairn.info, Educa-Psy",
    titre: "Filles, garçons : ce n'est pas (que) l'apparence qui fait l'estime de soi des adolescents",
    resume: "On répète souvent que les adolescentes jugent leur valeur à leur apparence. Une étude menée auprès de 1 427 adolescents québécois, publiée en 2004 dans la revue Enfance, nuance fortement cette idée reçue : la compétence scolaire pèse au moins aussi lourd dans l'estime de soi des jeunes.",
    contenu: [
      "Comment les adolescents se perçoivent-ils — compétents ou non à l'école, en sport, dans leurs amitiés, dans leur apparence — et qu'est-ce qui nourrit le plus leur estime de soi globale ? Amélie Seidah, Thérèse Bouffard et Carole Vezeau ont posé la question à 840 filles et 587 garçons de première, troisième et cinquième secondaire (environ 12 à 17 ans), à l'aide du Profil des perceptions de soi à l'adolescence de Susan Harter, un questionnaire de référence en psychologie du développement.",
      "## Ce que l'étude a établi",
      "Trois résultats ressortent. D'abord, il existe bien des différences entre filles et garçons : elles apparaissent dans l'estime de soi générale et dans trois domaines particuliers de perception de soi. Ensuite — et c'est le résultat le plus intéressant — l'hypothèse selon laquelle l'apparence physique serait le domaine le plus fortement lié à l'estime de soi des jeunes n'a été que **partiellement confirmée** : les relations observées avec l'apparence sont élevées, mais pas davantage que celles observées avec la **compétence scolaire**. Autrement dit, se sentir capable de réussir à l'école compte au moins autant que l'image que l'on a de son corps. Enfin, chez les garçons, le lien entre l'estime de soi et le sentiment de compétence sociale semble s'accroître avec l'âge, alors qu'aucune relation de ce type n'a été observée pour le domaine des relations sentimentales.",
      "## Ce que cela change concrètement",
      "Pour les parents et les enseignants, le message est double. Valoriser un adolescent ne passe pas seulement par des compliments sur son apparence — terrain fragile à cet âge — mais aussi, et peut-être surtout, par des expériences de réussite scolaire réelles et reconnues. Et parce que les profils diffèrent selon le sexe et l'âge, une même parole n'aura pas le même effet sur une fille de 13 ans et sur un garçon de 17 ans : c'est en observant *dans quel domaine* un jeune se sent fragile que l'on peut l'aider le plus juste.",
      "**Sources :**\n[1] Seidah, A., Bouffard, T. & Vezeau, C. (2004). « Perceptions de soi à l'adolescence : différences entre filles et garçons ». *Enfance*, 56(4), 405–420. Presses Universitaires de France. DOI : 10.3917/enf.564.0405 — repéré et vérifié sur Cairn.info. https://shs.cairn.info/revue-enfance1-2004-4-page-405?lang=fr",
    ],
    titre_en: "Girls, Boys: It Is Not (Only) Appearance That Shapes Adolescents' Self-Esteem",
    resume_en: "It is often said that teenage girls judge their worth by their appearance. A study of 1,427 Quebec adolescents, published in 2004 in the journal Enfance, strongly qualifies that assumption: academic competence weighs at least as heavily in young people's self-esteem.",
    contenu_en: [
      "How do adolescents perceive themselves — competent or not at school, in sports, in their friendships, in their appearance — and what feeds their global self-esteem the most? Amélie Seidah, Thérèse Bouffard and Carole Vezeau asked 840 girls and 587 boys in the first, third and fifth years of secondary school (roughly ages 12 to 17), using Susan Harter's Self-Perception Profile for Adolescents, a benchmark questionnaire in developmental psychology.",
      "## What the study found",
      "Three findings stand out. First, there are indeed differences between girls and boys: they appear in general self-esteem and in three specific domains of self-perception. Second — and this is the most interesting result — the hypothesis that physical appearance would be the domain most strongly linked to young people's self-esteem was only **partially confirmed**: the relationships observed with appearance are high, but no higher than those observed with **scholastic competence**. In other words, feeling capable of succeeding at school counts at least as much as the image one has of one's body. Finally, among boys, the link between self-esteem and perceived social competence seems to grow with age, while no such relationship was observed for the romantic relationships domain.",
      "## What this changes in practice",
      "For parents and teachers, the message is twofold. Supporting an adolescent does not rest only on compliments about appearance — fragile ground at that age — but also, and perhaps above all, on real, recognized experiences of academic success. And because profiles differ by sex and age, the same words will not have the same effect on a 13-year-old girl and a 17-year-old boy: it is by observing *in which domain* a young person feels fragile that we can help them most accurately.",
      "**Sources:**\n[1] Seidah, A., Bouffard, T. & Vezeau, C. (2004). 'Perceptions de soi à l'adolescence : différences entre filles et garçons' [Self-perceptions in adolescence: differences between girls and boys]. *Enfance*, 56(4), 405–420. Presses Universitaires de France. DOI: 10.3917/enf.564.0405 — found and verified on Cairn.info. https://shs.cairn.info/revue-enfance1-2004-4-page-405?lang=fr",
    ],
    titre_ht: "Tifi, gason : se pa (sèlman) aparans ki fè estim tèt adolesan yo",
    resume_ht: "Yo souvan di tifi adolesan jije valè yo sou aparans yo. Yon etid ki te fèt sou 1 427 adolesan Kebèk, ki te parèt an 2004 nan revu Enfance, nyanse lide sa a anpil : konpetans lekòl peze omwen menm pwa nan estim tèt jèn yo.",
    contenu_ht: [
      "Kijan adolesan yo wè tèt yo — èske yo konpetan lekòl, nan espò, nan zanmitay yo, nan aparans yo — epi kisa ki nouri estim tèt global yo plis? Amélie Seidah, Thérèse Bouffard ak Carole Vezeau te poze kesyon an bay 840 tifi ak 587 gason nan premye, twazyèm ak senkyèm segondè (anviwon 12 a 17 an), avèk Pwofil pèsepsyon tèt nan adolesans Susan Harter, yon kesyonè referans nan sikoloji devlopman.",
      "## Sa etid la etabli",
      "Twa rezilta soti. Dabò, gen diferans tout bon ant tifi ak gason : yo parèt nan estim tèt jeneral ak nan twa domèn patikilye pèsepsyon tèt. Apre — epi se rezilta ki pi enteresan an — ipotèz ki di aparans fizik ta domèn ki pi fò lye ak estim tèt jèn yo te sèlman **an pati konfime** : relasyon yo obsève ak aparans yo wo, men pa plis pase sa yo obsève ak **konpetans lekòl**. Sa vle di, lè w santi w kapab reyisi lekòl, sa konte omwen menm jan ak imaj ou genyen de kò w. Finalman, lakay gason yo, lyen ant estim tèt ak santiman konpetans sosyal sanble grandi ak laj, pandan yo pa obsève okenn relasyon konsa pou domèn relasyon santimantal yo.",
      "## Sa sa chanje konkrètman",
      "Pou paran ak anseyan, mesaj la doub. Valorize yon adolesan pa pase sèlman nan konpliman sou aparans li — yon tèren frajil nan laj sa a — men tou, epi petèt sitou, nan eksperyans reyisit lekòl ki reyèl epi yo rekonèt. Epi paske pwofil yo diferan selon sèks ak laj, menm pawòl la pap gen menm efè sou yon tifi 13 an ak yon gason 17 an : se lè w obsève *nan ki domèn* yon jèn santi l frajil ou ka ede l pi jis.",
      "**Sous :**\n[1] Seidah, A., Bouffard, T. & Vezeau, C. (2004). « Perceptions de soi à l'adolescence : différences entre filles et garçons ». *Enfance*, 56(4), 405–420. Presses Universitaires de France. DOI : 10.3917/enf.564.0405 — yo te jwenn li epi verifye l sou Cairn.info. https://shs.cairn.info/revue-enfance1-2004-4-page-405?lang=fr",
    ],
    titre_es: "Niñas, niños: no es (solo) la apariencia lo que construye la autoestima de los adolescentes",
    resume_es: "Se repite a menudo que las adolescentes juzgan su valor por su apariencia. Un estudio con 1 427 adolescentes de Quebec, publicado en 2004 en la revista Enfance, matiza fuertemente esa idea: la competencia escolar pesa al menos tanto en la autoestima de los jóvenes.",
    contenu_es: [
      "¿Cómo se perciben los adolescentes — competentes o no en la escuela, en el deporte, en sus amistades, en su apariencia — y qué alimenta más su autoestima global? Amélie Seidah, Thérèse Bouffard y Carole Vezeau lo preguntaron a 840 niñas y 587 niños de primero, tercero y quinto de secundaria (entre 12 y 17 años aproximadamente), con el Perfil de autopercepciones en la adolescencia de Susan Harter, un cuestionario de referencia en psicología del desarrollo.",
      "## Lo que estableció el estudio",
      "Destacan tres resultados. Primero, sí existen diferencias entre niñas y niños: aparecen en la autoestima general y en tres ámbitos concretos de la autopercepción. Segundo — y es el resultado más interesante —, la hipótesis de que la apariencia física sería el ámbito más fuertemente vinculado a la autoestima de los jóvenes solo se **confirmó parcialmente**: las relaciones observadas con la apariencia son elevadas, pero no más que las observadas con la **competencia escolar**. Dicho de otro modo, sentirse capaz de tener éxito en la escuela cuenta al menos tanto como la imagen que uno tiene de su cuerpo. Por último, en los niños, el vínculo entre la autoestima y el sentimiento de competencia social parece aumentar con la edad, mientras que no se observó ninguna relación de este tipo en el ámbito de las relaciones sentimentales.",
      "## Lo que esto cambia en concreto",
      "Para las familias y el profesorado, el mensaje es doble. Valorar a un adolescente no pasa solo por cumplidos sobre su apariencia — un terreno frágil a esa edad —, sino también, y quizá sobre todo, por experiencias reales y reconocidas de éxito escolar. Y como los perfiles difieren según el sexo y la edad, una misma palabra no tendrá el mismo efecto en una niña de 13 años que en un niño de 17: observando *en qué ámbito* se siente frágil un joven es como mejor se le puede ayudar.",
      "**Fuentes:**\n[1] Seidah, A., Bouffard, T. & Vezeau, C. (2004). « Perceptions de soi à l'adolescence : différences entre filles et garçons ». *Enfance*, 56(4), 405–420. Presses Universitaires de France. DOI: 10.3917/enf.564.0405 — localizado y verificado en Cairn.info. https://shs.cairn.info/revue-enfance1-2004-4-page-405?lang=fr",
    ],
  },
  {
    id: "reussite-scolaire-milieux-defavorises-oubrayrie",
    urlStatique: "reussite-scolaire-milieux-defavorises.html",
    categorie: "Éducation",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T18:10:00Z",
    dateModif: "2026-11-28T18:10:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f5/In_Zaporizhzhia%2C_the_President_Visited_an_Underground_School_and_Spoke_with_Children_on_December_12%2C_2024_-_16.jpg/1280px-In_Zaporizhzhia%2C_the_President_Visited_an_Underground_School_and_Spoke_with_Children_on_December_12%2C_2024_-_16.jpg",
    imageWidth: 1280,
    imageHeight: 854,
    imageAlt: "Des élèves en cours dans une école souterraine de Zaporijjia (Ukraine), le 12 décembre 2024 : apprendre malgré un contexte d'adversité (CC0 / Présidence de l'Ukraine, via Wikimedia Commons)",
    articlesSimilairesIds: ["harcelement-scolaire-unesco", "etat-esprit-croissance-eleves-sisk"],
    motsCles: "réussite scolaire, milieux défavorisés, pratiques éducatives, estime de soi, compétences cognitives, éducation, revue Spirale, Persée, Educa-Psy",
    titre: "Réussir à l'école malgré un milieu défavorisé : ce que la famille change vraiment",
    resume: "Pourquoi certains adolescents de milieux défavorisés réussissent-ils brillamment à l'école, là où le déterminisme social prédirait l'échec ? En 1997, deux chercheuses ont étudié 317 collégiens en réussite scolaire issus de milieux défavorisés : leurs pratiques éducatives familiales, leur estime de soi et leurs compétences cognitives racontent une tout autre histoire que celle des « dons ».",
    contenu: [
      "On parle habituellement d'échec plutôt que de réussite, écrivent Nathalie Oubrayrie et Odette Lescarret en ouverture de leur article publié en 1997 dans *Spirale — Revue de recherches en éducation*. Or les situations de « réussite paradoxale » existent, et elles interrogent : si tout n'est pas « joué avant six ans », qu'est-ce qui, à l'adolescence, fait la différence ? Les auteures se sont centrées sur l'interaction entre trois facteurs : les **pratiques éducatives des parents**, le **niveau d'estime de soi** des adolescents et leurs **compétences cognitives** — définies ici par le style cognitif de dépendance/indépendance à l'égard du champ, c'est-à-dire la capacité à analyser une situation en se dégageant de son contexte immédiat.",
      "## Ce que la recherche met en lumière",
      "Le point de départ des auteures est clair : l'estime de soi et les compétences cognitives constituent deux dimensions essentielles de la « personnalisation » de l'adolescent, et elles s'avèrent très tôt déterminantes dans la réussite scolaire. La question devient alors pratique : en quoi les pratiques éducatives de la famille **facilitent-elles ou freinent-elles** la dynamique de ces processus psychologiques ? En étudiant des adolescents qui réussissent *malgré* un contexte social défavorable, l'étude montre que la famille conserve un rôle propre dans le rapport de l'enfant au savoir : elle met en place — ou non — des « fonctions éducatives favorables aux stratégies de réussite ». La réussite de ces collégiens ne s'explique donc ni par un don inné, ni par la seule école : elle se construit aussi dans la manière dont la famille accompagne, valorise et structure le travail et la confiance de l'adolescent.",
      "## Ce que cela change concrètement",
      "Pour les familles, c'est une nouvelle encourageante et exigeante à la fois : nul besoin d'être fortuné ou diplômé pour soutenir la réussite de son enfant — ce qui compte, ce sont des pratiques : l'intérêt porté au travail scolaire, la valorisation des efforts, un cadre qui développe l'autonomie de pensée. Pour les écoles, l'étude rappelle que l'adolescence n'est pas un âge où « tout est joué » : estime de soi et compétences de contrôle cognitif y prennent une dynamique telle que la suite du parcours peut encore s'en infléchir — à condition d'être accompagnées.",
      "**Sources :**\n[1] Oubrayrie, N. & Lescarret, O. (1997). « Pratiques éducatives, estime de soi et compétences cognitives : étude de la réussite scolaire des adolescents issus de milieux défavorisés ». *Spirale — Revue de recherches en éducation*, n° 20, 7–24 — repéré et vérifié sur Persée. https://www.persee.fr/doc/spira_0994-3722_1997_num_20_1_1589",
    ],
    titre_en: "Succeeding at School Despite a Disadvantaged Background: What the Family Really Changes",
    resume_en: "Why do some adolescents from disadvantaged backgrounds succeed brilliantly at school, where social determinism would predict failure? In 1997, two researchers studied 317 high-achieving secondary students from disadvantaged backgrounds: their family educational practices, self-esteem and cognitive skills tell a very different story from that of 'gifts'.",
    contenu_en: [
      "We usually talk about failure rather than success, write Nathalie Oubrayrie and Odette Lescarret at the opening of their article published in 1997 in *Spirale — Revue de recherches en éducation*. Yet 'paradoxical success' exists, and it raises questions: if everything is not 'decided before the age of six', what makes the difference in adolescence? The authors focused on the interaction between three factors: **parents' educational practices**, adolescents' **level of self-esteem** and their **cognitive skills** — defined here by the field dependence/independence cognitive style, that is, the ability to analyse a situation by detaching oneself from its immediate context.",
      "## What the research highlights",
      "The authors' starting point is clear: self-esteem and cognitive skills are two essential dimensions of the adolescent's 'personalization', and they prove decisive for school success very early on. The question then becomes practical: how do family educational practices **facilitate or hinder** the dynamics of these psychological processes? By studying adolescents who succeed *despite* an unfavourable social context, the study shows that the family retains a role of its own in the child's relationship to knowledge: it sets up — or does not — 'educational functions favourable to success strategies'. These students' success is therefore explained neither by an innate gift nor by school alone: it is also built through the way the family supports, values and structures the adolescent's work and confidence.",
      "## What this changes in practice",
      "For families, this is encouraging and demanding news at once: there is no need to be wealthy or highly educated to support a child's success — what counts is practices: interest in schoolwork, valuing effort, a framework that develops independent thinking. For schools, the study is a reminder that adolescence is not an age when 'everything is already decided': self-esteem and cognitive control skills take on such momentum there that the rest of the pathway can still shift — provided they are supported.",
      "**Sources:**\n[1] Oubrayrie, N. & Lescarret, O. (1997). 'Pratiques éducatives, estime de soi et compétences cognitives : étude de la réussite scolaire des adolescents issus de milieux défavorisés' [Educational practices, self-esteem and cognitive skills: a study of school success among adolescents from disadvantaged backgrounds]. *Spirale — Revue de recherches en éducation*, no. 20, 7–24 — found and verified on Persée. https://www.persee.fr/doc/spira_0994-3722_1997_num_20_1_1589",
    ],
    titre_ht: "Reyisi lekòl malgre yon milye defavorize : sa fanmi an chanje tout bon vre",
    resume_ht: "Poukisa kèk adolesan ki soti nan milye defavorize reyisi byen lekòl, kote determinis sosyal ta predi echèk? An 1997, de chèchèz te etidye 317 kolèjyen ki t ap reyisi e ki soti nan milye defavorize : pratik edikatif fanmi yo, estim tèt yo ak konpetans konitif yo rakonte yon lòt istwa pase istwa « don » yo.",
    contenu_ht: [
      "Yo abitye pale de echèk olye de reyisit, Nathalie Oubrayrie ak Odette Lescarret ekri nan kòmansman atik yo ki te parèt an 1997 nan *Spirale — Revue de recherches en éducation*. Poutan, sitiyasyon « reyisit paradoksal » egziste, epi yo poze kesyon : si tout bagay pa « jwe anvan sis an », kisa, nan adolesans, ki fè diferans lan? Otè yo te konsantre sou entèaksyon ant twa faktè : **pratik edikatif paran yo**, **nivo estim tèt** adolesan yo ak **konpetans konitif** yo — yo defini l isit la pa stil konitif depandans/endepandans anvè chan an, sa vle di kapasite pou analize yon sitiyasyon pandan w detache w de kontèks imedyat li.",
      "## Sa rechèch la mete an limyè",
      "Pwen depa otè yo klè : estim tèt ak konpetans konitif se de dimansyon esansyèl nan « pèsonalizasyon » adolesan an, epi yo detèminan trè bonè nan reyisit lekòl. Kesyon an vin pratik : nan ki mezi pratik edikatif fanmi an **fasilite oswa frennen** dinamik pwosesis sikolojik sa yo? Lè yo etidye adolesan ki reyisi *malgre* yon kontèks sosyal defavorab, etid la montre fanmi an kenbe yon wòl pa l nan relasyon timoun nan ak konesans : li mete an plas — oswa li pa mete — « fonksyon edikatif favorab a estrateji reyisit ». Reyisit kolèjyen sa yo pa eksplike ni pa yon don ki fèt ak yo, ni pa lekòl la sèlman : li konstwi tou nan fason fanmi an akonpaye, valorize epi estriktire travay ak konfyans adolesan an.",
      "## Sa sa chanje konkrètman",
      "Pou fanmi yo, se yon nouvèl ki ankourajan epi ki egzije an menm tan : ou pa bezwen rich oswa diplome pou w soutni reyisit pitit ou — sa ki konte, se pratik yo : enterè pou travay lekòl la, valorizasyon efò yo, yon kad ki devlope otonomi panse. Pou lekòl yo, etid la raple adolesans se pa yon laj kote « tout bagay fin jwe » : estim tèt ak konpetans kontwòl konitif pran yon dinamik la ki fè rès pakou a ka toujou chanje — si yo akonpaye yo.",
      "**Sous :**\n[1] Oubrayrie, N. & Lescarret, O. (1997). « Pratiques éducatives, estime de soi et compétences cognitives : étude de la réussite scolaire des adolescents issus de milieux défavorisés ». *Spirale — Revue de recherches en éducation*, n° 20, 7–24 — yo te jwenn li epi verifye l sou Persée. https://www.persee.fr/doc/spira_0994-3722_1997_num_20_1_1589",
    ],
    titre_es: "Tener éxito en la escuela a pesar de un entorno desfavorecido: lo que la familia cambia de verdad",
    resume_es: "¿Por qué algunos adolescentes de entornos desfavorecidos tienen un éxito brillante en la escuela, donde el determinismo social predeciría el fracaso? En 1997, dos investigadoras estudiaron a 317 alumnos de secundaria con éxito escolar procedentes de entornos desfavorecidos: sus prácticas educativas familiares, su autoestima y sus competencias cognitivas cuentan una historia muy distinta a la de los «dones».",
    contenu_es: [
      "Habitualmente se habla de fracaso más que de éxito, escriben Nathalie Oubrayrie y Odette Lescarret al inicio de su artículo publicado en 1997 en *Spirale — Revue de recherches en éducation*. Sin embargo, las situaciones de «éxito paradójico» existen y plantean preguntas: si no todo está «jugado antes de los seis años», ¿qué marca la diferencia en la adolescencia? Las autoras se centraron en la interacción entre tres factores: las **prácticas educativas de los padres**, el **nivel de autoestima** de los adolescentes y sus **competencias cognitivas** — definidas aquí por el estilo cognitivo de dependencia/independencia de campo, es decir, la capacidad de analizar una situación desligándose de su contexto inmediato.",
      "## Lo que pone de relieve la investigación",
      "El punto de partida de las autoras es claro: la autoestima y las competencias cognitivas constituyen dos dimensiones esenciales de la «personalización» del adolescente, y resultan determinantes muy pronto en el éxito escolar. La cuestión se vuelve entonces práctica: ¿en qué medida las prácticas educativas de la familia **facilitan o frenan** la dinámica de estos procesos psicológicos? Al estudiar a adolescentes que tienen éxito *a pesar de* un contexto social desfavorable, el estudio muestra que la familia conserva un papel propio en la relación del niño con el saber: pone en marcha — o no — «funciones educativas favorables a las estrategias de éxito». El éxito de estos alumnos no se explica, por tanto, ni por un don innato ni solo por la escuela: también se construye en la manera en que la familia acompaña, valora y estructura el trabajo y la confianza del adolescente.",
      "## Lo que esto cambia en concreto",
      "Para las familias, es una noticia alentadora y exigente a la vez: no hace falta ser rico ni tener títulos para apoyar el éxito de un hijo; lo que cuenta son las prácticas: el interés por el trabajo escolar, la valoración del esfuerzo, un marco que desarrolle la autonomía de pensamiento. Para las escuelas, el estudio recuerda que la adolescencia no es una edad en la que «todo está jugado»: la autoestima y las competencias de control cognitivo adquieren allí una dinámica tal que el resto del recorrido aún puede inflexionarse, siempre que reciban acompañamiento.",
      "**Fuentes:**\n[1] Oubrayrie, N. & Lescarret, O. (1997). « Pratiques éducatives, estime de soi et compétences cognitives : étude de la réussite scolaire des adolescents issus de milieux défavorisés ». *Spirale — Revue de recherches en éducation*, n.º 20, 7–24 — localizado y verificado en Persée. https://www.persee.fr/doc/spira_0994-3722_1997_num_20_1_1589",
    ],
  },
  {
    id: "etat-esprit-croissance-eleves-sisk",
    urlStatique: "etat-esprit-croissance-eleves.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T18:00:00Z",
    dateModif: "2026-11-28T18:00:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/f/ff/Smiling_Student_Working_on_Assignments_at_Desk.jpg/1280px-Smiling_Student_Working_on_Assignments_at_Desk.jpg",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Une élève souriante travaillant à ses devoirs à son bureau (CC BY 4.0 / Heidy Garcia, via Wikimedia Commons)",
    articlesSimilairesIds: ["estime-de-soi-adolescents-seidah", "devoirs-utiles-ou-pas-recherches"],
    motsCles: "état d'esprit de croissance, growth mindset, réussite scolaire, méta-analyse, Psychological Science, théories implicites, élèves, Educa-Psy",
    titre: "« Il suffit d'y croire » ? Ce que 365 915 élèves révèlent sur l'état d'esprit de croissance",
    resume: "Croire que l'intelligence se développe par l'effort rendrait les élèves meilleurs : c'est la promesse séduisante de l'« état d'esprit de croissance » (growth mindset). En 2018, deux méta-analyses publiées dans Psychological Science ont passé 273 études au crible. Verdict : l'effet existe, mais il est faible — sauf, peut-être, pour les élèves qui en ont le plus besoin.",
    contenu: [
      "Les « états d'esprit » (ou théories implicites) sont les croyances que l'on entretient sur la nature de nos aptitudes : l'intelligence est-elle fixe, ou peut-elle se développer avec l'effort ? Selon la théorie, les élèves dotés d'un état d'esprit de croissance obtiendraient de meilleurs résultats scolaires que ceux qui croient leurs capacités figées. Victoria Sisk et ses collègues (Case Western Reserve University et Michigan State University) ont voulu mesurer cet effet sans complaisance, à travers deux méta-analyses — des études qui combinent statistiquement les résultats de centaines de recherches antérieures.",
      "## Ce que les méta-analyses ont établi",
      "La première méta-analyse, qui regroupe 273 études et **365 915 participants**, a mesuré la force du lien entre état d'esprit et réussite scolaire : ce lien existe, mais il est **faible**. La seconde, portant sur 43 études et **57 155 participants**, a évalué l'efficacité des interventions destinées à enseigner un état d'esprit de croissance : leur effet moyen sur la réussite est **petit**. Les auteures concluent sans détour que les effets globaux sont faibles pour les deux méta-analyses. Un résultat nuance toutefois ce tableau : certains éléments soutiennent l'idée que les élèves de **milieu socio-économique défavorisé** ou **en risque d'échec scolaire** pourraient tirer davantage de bénéfice de ces interventions.",
      "## Ce que cela change concrètement",
      "Pour les écoles et les familles, la leçon n'est pas d'abandonner l'idée, mais de la remettre à sa juste place. Encourager un élève à voir l'effort comme un levier reste une posture saine — elle ne remplace ni l'enseignement, ni l'entraînement, ni l'accompagnement. Et si des programmes « état d'esprit » doivent être financés, la recherche suggère de les cibler en priorité sur les élèves les plus fragiles, plutôt que de les déployer partout avec des promesses exagérées. En science comme en éducation, les solutions miracles n'existent pas : il y a des effets réels, modestes, et des contextes où ils comptent davantage.",
      "**Sources :**\n[1] Sisk, V. F., Burgoyne, A. P., Sun, J., Butler, J. L. & Macnamara, B. N. (2018). « To What Extent and Under Which Circumstances Are Growth Mind-Sets Important to Academic Achievement? Two Meta-Analyses ». *Psychological Science*, 29(4), 549–571. DOI : 10.1177/0956797617739704 — repéré via Google Scholar, vérifié sur PubMed (PMID : 29505339). https://pubmed.ncbi.nlm.nih.gov/29505339/ et https://doi.org/10.1177/0956797617739704",
    ],
    titre_en: "'Just Believe in Yourself'? What 365,915 Students Reveal About the Growth Mindset",
    resume_en: "Believing that intelligence develops through effort is supposed to make students better: that is the appealing promise of the 'growth mindset'. In 2018, two meta-analyses published in Psychological Science sifted through 273 studies. Verdict: the effect exists, but it is weak — except, perhaps, for the students who need it most.",
    contenu_en: [
      "'Mindsets' (or implicit theories) are the beliefs we hold about the nature of our abilities: is intelligence fixed, or can it grow with effort? According to the theory, students with a growth mindset would achieve better school results than those who believe their abilities are set in stone. Victoria Sisk and her colleagues (Case Western Reserve University and Michigan State University) set out to measure this effect without complacency, through two meta-analyses — studies that statistically combine the results of hundreds of earlier research projects.",
      "## What the meta-analyses established",
      "The first meta-analysis, covering 273 studies and **365,915 participants**, measured the strength of the link between mindset and academic achievement: the link exists, but it is **weak**. The second, covering 43 studies and **57,155 participants**, assessed the effectiveness of interventions designed to teach a growth mindset: their average effect on achievement is **small**. The authors conclude bluntly that overall effects are weak for both meta-analyses. One finding, however, nuances the picture: some evidence supports the idea that students from **low socio-economic backgrounds** or **at risk of academic failure** might benefit more from these interventions.",
      "## What this changes in practice",
      "For schools and families, the lesson is not to abandon the idea, but to put it in its proper place. Encouraging a student to see effort as a lever remains a healthy stance — it replaces neither teaching, nor practice, nor support. And if 'mindset' programmes are to be funded, the research suggests targeting them first at the most vulnerable students, rather than rolling them out everywhere with exaggerated promises. In science as in education, miracle solutions do not exist: there are real, modest effects, and contexts in which they matter more.",
      "**Sources:**\n[1] Sisk, V. F., Burgoyne, A. P., Sun, J., Butler, J. L. & Macnamara, B. N. (2018). 'To What Extent and Under Which Circumstances Are Growth Mind-Sets Important to Academic Achievement? Two Meta-Analyses'. *Psychological Science*, 29(4), 549–571. DOI: 10.1177/0956797617739704 — found via Google Scholar, verified on PubMed (PMID: 29505339). https://pubmed.ncbi.nlm.nih.gov/29505339/ and https://doi.org/10.1177/0956797617739704",
    ],
    titre_ht: "« Ou jis bezwen kwè »? Sa 365 915 elèv revele sou eta despri kwasans lan",
    resume_ht: "Kwè entèlijans devlope ak efò ta fè elèv yo vin pi bon : se pwomès atiran « eta despri kwasans » lan (growth mindset). An 2018, de meta-analiz ki te parèt nan Psychological Science te pase 273 etid nan paswa. Vèdik : efè a egziste, men li fèb — eksepte, petèt, pou elèv ki pi bezwen l yo.",
    contenu_ht: [
      "« Eta despri » yo (oswa teyori enplisit) se kwayans nou genyen sou nati kapasite nou : èske entèlijans fiks, oswa èske l ka devlope ak efò? Dapre teyori a, elèv ki gen yon eta despri kwasans ta jwenn pi bon rezilta lekòl pase sa ki kwè kapasite yo fije. Victoria Sisk ak kòlèg li yo (Case Western Reserve University ak Michigan State University) te vle mezire efè sa a san konplezans, atravè de meta-analiz — etid ki konbine estatistikman rezilta santèn rechèch ki te fèt anvan.",
      "## Sa meta-analiz yo etabli",
      "Premye meta-analiz la, ki regwoupe 273 etid ak **365 915 patisipan**, te mezire fòs lyen ant eta despri ak reyisit lekòl : lyen an egziste, men li **fèb**. Dezyèm lan, ki pote sou 43 etid ak **57 155 patisipan**, te evalye efikasite entèvansyon ki vize anseye yon eta despri kwasans : efè mwayen yo sou reyisit la **piti**. Otè yo konkli san detou efè global yo fèb pou toude meta-analiz yo. Yon rezilta nyanse tablo a sepandan : kèk eleman soutni lide elèv ki soti nan **milieu sosyo-ekonomik defavorize** oswa ki **an risk echèk lekòl** ta ka tire plis benefis nan entèvansyon sa yo.",
      "## Sa sa chanje konkrètman",
      "Pou lekòl ak fanmi, leson an se pa abandone lide a, men remete l nan plas li. Ankouraje yon elèv wè efò kòm yon levye rete yon atitid ki sen — li pa ranplase ni ansèyman, ni antrenman, ni akonpayman. Epi si yo dwe finanse pwogram « eta despri », rechèch la sijere yo vize an priyorite elèv ki pi frajil yo, olye yo deplwaye yo toupatou ak pwomès ekzajere. Nan syans tankou nan edikasyon, solisyon mirak pa egziste : gen efè ki reyèl, ki modès, ak kontèks kote yo konte plis.",
      "**Sous :**\n[1] Sisk, V. F., Burgoyne, A. P., Sun, J., Butler, J. L. & Macnamara, B. N. (2018). « To What Extent and Under Which Circumstances Are Growth Mind-Sets Important to Academic Achievement? Two Meta-Analyses ». *Psychological Science*, 29(4), 549–571. DOI : 10.1177/0956797617739704 — yo te jwenn li via Google Scholar, verifye sou PubMed (PMID : 29505339). https://pubmed.ncbi.nlm.nih.gov/29505339/ epi https://doi.org/10.1177/0956797617739704",
    ],
    titre_es: "«¿Basta con creer en uno mismo?» Lo que 365 915 alumnos revelan sobre la mentalidad de crecimiento",
    resume_es: "Creer que la inteligencia se desarrolla con el esfuerzo haría mejores a los alumnos: es la atractiva promesa de la «mentalidad de crecimiento» (growth mindset). En 2018, dos metaanálisis publicados en Psychological Science examinaron 273 estudios. Veredicto: el efecto existe, pero es débil — salvo, quizá, para los alumnos que más lo necesitan.",
    contenu_es: [
      "Las «mentalidades» (o teorías implícitas) son las creencias que mantenemos sobre la naturaleza de nuestras aptitudes: ¿la inteligencia es fija o puede desarrollarse con el esfuerzo? Según la teoría, los alumnos con una mentalidad de crecimiento obtendrían mejores resultados escolares que quienes creen que sus capacidades están fijadas. Victoria Sisk y sus colegas (Case Western Reserve University y Michigan State University) quisieron medir este efecto sin complacencia, mediante dos metaanálisis: estudios que combinan estadísticamente los resultados de cientos de investigaciones anteriores.",
      "## Lo que establecieron los metaanálisis",
      "El primer metaanálisis, que reúne 273 estudios y **365 915 participantes**, midió la fuerza del vínculo entre mentalidad y rendimiento académico: el vínculo existe, pero es **débil**. El segundo, con 43 estudios y **57 155 participantes**, evaluó la eficacia de las intervenciones destinadas a enseñar una mentalidad de crecimiento: su efecto medio sobre el rendimiento es **pequeño**. Las autoras concluyen sin rodeos que los efectos globales son débiles en ambos metaanálisis. Un resultado matiza, sin embargo, este panorama: algunos elementos apoyan la idea de que los alumnos de **entorno socioeconómico desfavorecido** o **en riesgo de fracaso escolar** podrían beneficiarse más de estas intervenciones.",
      "## Lo que esto cambia en concreto",
      "Para las escuelas y las familias, la lección no es abandonar la idea, sino ponerla en su justo lugar. Animar a un alumno a ver el esfuerzo como una palanca sigue siendo una postura sana: no sustituye ni a la enseñanza, ni a la práctica, ni al acompañamiento. Y si se financian programas de «mentalidad», la investigación sugiere dirigirlos prioritariamente a los alumnos más frágiles, en lugar de desplegarlos por todas partes con promesas exageradas. En ciencia como en educación, las soluciones milagrosas no existen: hay efectos reales, modestos, y contextos en los que importan más.",
      "**Fuentes:**\n[1] Sisk, V. F., Burgoyne, A. P., Sun, J., Butler, J. L. & Macnamara, B. N. (2018). « To What Extent and Under Which Circumstances Are Growth Mind-Sets Important to Academic Achievement? Two Meta-Analyses ». *Psychological Science*, 29(4), 549–571. DOI: 10.1177/0956797617739704 — localizado vía Google Scholar, verificado en PubMed (PMID: 29505339). https://pubmed.ncbi.nlm.nih.gov/29505339/ y https://doi.org/10.1177/0956797617739704",
    ],
  },
  {
    id: "sante-mentale-adolescents-oms",
    urlStatique: "sante-mentale-adolescents.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T16:00:00Z",
    dateModif: "2026-11-28T16:00:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/7/7a/APG_STEM_Expo_hosts_400_local_ninth-grade_students_141118-A-BX117-017.jpg/1280px-APG_STEM_Expo_hosts_400_local_ninth-grade_students_141118-A-BX117-017.jpg",
    imageWidth: 1280,
    imageHeight: 848,
    imageAlt: "Deux élèves de 14 et 15 ans lors d'une activité scientifique scolaire (photo : Stacy Smith / U.S. Army, domaine public, via Wikimedia Commons)",
    articlesSimilairesIds: ["stress-pas-toujours-ennemi", "pourquoi-difficile-changer-habitude"],
    motsCles: "santé mentale adolescents, OMS, troubles mentaux, anxiété, dépression, suicide jeunes, prévention, psychologie, Educa-Psy",
    titre: "Un adolescent sur sept souffre d'un trouble mental — et la plupart ne reçoivent aucune aide",
    resume: "Un jeune sur sept. Derrière ce chiffre de l'Organisation mondiale de la Santé (OMS), des millions d'adolescents souffrent en silence — et le suicide est devenu la troisième cause de décès chez les 15-29 ans.",
    contenu: [
      "À l'échelle mondiale, un adolescent âgé de 10 à 19 ans sur sept (14 %) souffre d'un trouble mental, selon la fiche d'information de l'OMS publiée le 1er septembre 2025. Ces troubles représentent à eux seuls 15 % de la charge mondiale de morbidité dans cette tranche d'âge. Et pourtant, souligne l'OMS, ils restent « en général négligés et ne sont pas traités ».",
      "## L'anxiété et la dépression en tête",
      "Les troubles anxieux sont les plus répandus : ils touchent environ 4,1 % des 10-14 ans et 5,3 % des 15-19 ans. La dépression concerne, elle, 1,3 % des 10-14 ans et 3,4 % des 15-19 ans. Avec les troubles du comportement, ces affections figurent parmi les principales causes de morbidité et de handicap chez les adolescents. Et lorsque ces troubles ne sont pas pris en charge à l'adolescence, leurs conséquences se font sentir jusqu'à l'âge adulte : santé physique et mentale fragilisée, scolarité perturbée, possibilités réduites de mener une vie épanouissante.",
      "## Le suicide, troisième cause de décès chez les 15-29 ans",
      "Le chiffre le plus brutal tient en une phrase : le suicide est la troisième cause de décès chez les jeunes de 15 à 29 ans. Parmi les facteurs de risque identifiés par l'OMS figurent l'usage nocif de l'alcool, la maltraitance pendant l'enfance, la stigmatisation qui décourage de demander de l'aide et les obstacles à l'accès aux soins. Autrement dit, une partie de ces drames peut être évitée — à condition de repérer et d'accompagner à temps.",
      "## Pourquoi les adolescents sont si exposés",
      "L'adolescence concentre les bouleversements : changements physiques, émotionnels et sociaux, exploration de l'identité, pression pour se conformer aux pairs. L'OMS cite aussi la pauvreté, la violence — en particulier la violence sexuelle et le harcèlement — et une éducation sévère parmi les risques connus. Plus les facteurs de risque s'accumulent, plus l'impact potentiel sur la santé mentale est important. À l'inverse, un environnement protecteur et favorable au sein de la famille, de l'école et de la communauté joue un rôle déterminant.",
      "## Agir tôt : ce que recommande l'OMS",
      "Pour l'OMS, la réponse tient en trois axes : promouvoir l'apprentissage socioaffectif et le bien-être psychologique, détecter tôt les troubles, et privilégier les approches non pharmacologiques, dans le respect des droits de l'enfant. L'initiative « Helping Adolescents Thrive » (HAT), menée conjointement par l'OMS et l'UNICEF, aide les pays à renforcer leurs politiques et leurs programmes en ce sens. Le message est clair : attendre que « ça passe » n'est pas une stratégie. Écouter, repérer, orienter — c'est dès l'adolescence que beaucoup se joue.",
      "**Sources :**\n[1] Organisation mondiale de la Santé (OMS). « Santé mentale des adolescentes et des adolescents », fiche d'information, 1er septembre 2025. https://www.who.int/fr/news-room/fact-sheets/detail/adolescent-mental-health\n[2] Institute for Health Metrics and Evaluation (IHME). *Global Burden of Disease (GBD) 2021*, base de données en ligne, Seattle, 2024 (données citées par l'OMS). https://vizhub.healthdata.org/gbd-results/",
    ],
    titre_en: "One in Seven Adolescents Lives with a Mental Disorder — and Most Receive No Help",
    resume_en: "One in seven young people. Behind this World Health Organization (WHO) figure, millions of adolescents suffer in silence — and suicide has become the third leading cause of death among 15-29-year-olds.",
    contenu_en: [
      "Globally, one in seven adolescents aged 10 to 19 (14%) experiences a mental disorder, according to the WHO fact sheet published on 1 September 2025. These conditions account for 15% of the global burden of disease in this age group. Yet, the WHO stresses, they remain largely unrecognized and untreated.",
      "## Anxiety and depression lead the way",
      "Anxiety disorders are the most prevalent: they affect about 4.1% of 10-14-year-olds and 5.3% of 15-19-year-olds. Depression affects 1.3% of 10-14-year-olds and 3.4% of 15-19-year-olds. Together with behavioural disorders, these conditions are among the leading causes of illness and disability among adolescents. And when they are not addressed in adolescence, the consequences carry into adulthood: poorer physical and mental health, disrupted schooling, and limited opportunities to lead a fulfilling life.",
      "## Suicide, the third leading cause of death among 15-29-year-olds",
      "The starkest figure fits in one sentence: suicide is the third leading cause of death among young people aged 15 to 29. Risk factors identified by the WHO include harmful use of alcohol, abuse during childhood, stigma that discourages seeking help, and barriers to accessing care. In other words, part of these tragedies can be prevented — provided problems are spotted and support comes in time.",
      "## Why adolescents are so exposed",
      "Adolescence concentrates upheaval: physical, emotional and social changes, identity exploration, and pressure to conform to peers. The WHO also cites poverty, violence — in particular sexual violence and bullying — and harsh parenting among known risks. The more risk factors accumulate, the greater the potential impact on mental health. Conversely, a protective and supportive environment within the family, at school and in the community plays a decisive role.",
      "## Acting early: what the WHO recommends",
      "For the WHO, the response has three pillars: promote social and emotional learning and psychological well-being, detect disorders early, and prioritize non-pharmacological approaches while respecting children's rights. The Helping Adolescents Thrive (HAT) initiative, run jointly by the WHO and UNICEF, helps countries strengthen their policies and programmes. The message is clear: waiting for it to 'just pass' is not a strategy. Listening, spotting, referring — much is decided in adolescence.",
      "**Sources:**\n[1] World Health Organization (WHO). 'Mental health of adolescents', fact sheet, 1 September 2025. https://www.who.int/news-room/fact-sheets/detail/adolescent-mental-health\n[2] Institute for Health Metrics and Evaluation (IHME). *Global Burden of Disease (GBD) 2021*, online database, Seattle, 2024 (data cited by the WHO). https://vizhub.healthdata.org/gbd-results/",
    ],
    titre_ht: "Yon adolesan sou sèt ap viv ak yon twoub mantal — epi pifò pa resevwa okenn èd",
    resume_ht: "Yon jèn sou sèt. Dèyè chif Òganizasyon Mondyal Lasante (OMS) sa a, gen milyon adolesan k ap soufri an silans — epi swisid vin twazyèm kòz lanmò lakay jèn 15 a 29 an.",
    contenu_ht: [
      "Nan tout mond lan, yon adolesan ki gen 10 a 19 an sou sèt (14 %) ap viv ak yon twoub mantal, dapre fich enfòmasyon OMS ki te parèt 1ye septanm 2025. Twoub sa yo reprezante 15 % chay maladi mondyal nan tranch laj sa a. Poutan, OMS presize yo rete, an jeneral, san yo pa rekonèt yo ni trete yo.",
      "## Enkyetid ak depresyon devan",
      "Twoub enkyetid yo se yo ki pi gaye : yo touche anviwon 4,1 % timoun 10-14 an ak 5,3 % jèn 15-19 an. Depresyon touche 1,3 % nan 10-14 an ak 3,4 % nan 15-19 an. Ansanm ak twoub konpòtman yo, yo fè pati prensipal kòz maladi ak andikap lakay adolesan. Epi lè yo pa pran yo an chaj pandan adolesans, konsekans yo kontinye jis nan laj granmoun.",
      "## Swisid, twazyèm kòz lanmò lakay 15-29 an",
      "Chif ki pi di a kenbe nan yon fraz : swisid se twazyèm kòz lanmò lakay jèn 15 a 29 an. Pami faktè risk OMS idantifye yo gen move itilizasyon alkòl, maltretans pandan anfans, estigma ki dekouraje moun mande èd, ak obstak pou jwenn swen. Sa vle di, yon pati nan dram sa yo ka evite — si yo repere pwoblèm nan epi akonpaye jèn nan atan.",
      "## Poukisa adolesan yo ekspoze konsa",
      "Adolesans se yon peryòd boulvèsman : chanjman fizik, emosyonèl ak sosyal, rechèch idantite, presyon kanmarad. OMS site tou povrete, vyolans — sitou vyolans seksyèl ak asèlman — epi edikasyon sevè pami risk yo konnen. Plis faktè risk yo akimile, plis enpak sou sante mantal la ka gwo. Okontrè, yon anviwònman ki pwoteje nan fanmi an, nan lekòl la ak nan kominote a jwe yon wòl detèminan.",
      "## Aji bonè : sa OMS rekòmande",
      "Pou OMS, repons la gen twa aks : ankouraje aprantisaj sosyo-emosyonèl ak byennèt sikolojik, detekte twoub yo bonè, epi bay priyorite a apwòch ki pa medikaman, nan respè dwa timoun. Inisyativ « Helping Adolescents Thrive » (HAT), OMS ak UNICEF ap mennen ansanm, ede peyi yo ranfòse politik ak pwogram yo. Mesaj la klè : tann pou « sa pase » se pa yon estrateji. Koute, repere, oryante — se depi adolesans anpil bagay jwe.",
      "**Sous :**\n[1] Òganizasyon Mondyal Lasante (OMS). « Santé mentale des adolescentes et des adolescents », fich enfòmasyon, 1ye septanm 2025. https://www.who.int/fr/news-room/fact-sheets/detail/adolescent-mental-health\n[2] Institute for Health Metrics and Evaluation (IHME). *Global Burden of Disease (GBD) 2021*, baz done an liy, Seattle, 2024 (done OMS site). https://vizhub.healthdata.org/gbd-results/",
    ],
    titre_es: "Uno de cada siete adolescentes vive con un trastorno mental — y la mayoría no recibe ninguna ayuda",
    resume_es: "Uno de cada siete jóvenes. Detrás de esta cifra de la Organización Mundial de la Salud (OMS), millones de adolescentes sufren en silencio — y el suicidio se ha convertido en la tercera causa de muerte entre los 15 y 29 años.",
    contenu_es: [
      "A nivel mundial, uno de cada siete adolescentes de 10 a 19 años (14 %) vive con un trastorno mental, según la nota descriptiva de la OMS publicada el 1 de septiembre de 2025. Estos trastornos representan el 15 % de la carga mundial de morbilidad en este grupo de edad. Y, sin embargo, subraya la OMS, en general siguen sin reconocerse ni tratarse.",
      "## La ansiedad y la depresión, a la cabeza",
      "Los trastornos de ansiedad son los más frecuentes: afectan a alrededor del 4,1 % de los jóvenes de 10 a 14 años y al 5,3 % de los de 15 a 19 años. La depresión afecta al 1,3 % de los de 10 a 14 años y al 3,4 % de los de 15 a 19 años. Junto con los trastornos del comportamiento, estas afecciones figuran entre las principales causas de enfermedad y discapacidad entre los adolescentes. Y cuando no se atienden en la adolescencia, sus consecuencias se prolongan hasta la edad adulta.",
      "## El suicidio, tercera causa de muerte entre los 15 y 29 años",
      "La cifra más dura cabe en una frase: el suicidio es la tercera causa de muerte entre los jóvenes de 15 a 29 años. Entre los factores de riesgo identificados por la OMS figuran el uso nocivo del alcohol, el maltrato durante la infancia, la estigmatización que desalienta la búsqueda de ayuda y los obstáculos para acceder a la atención. Dicho de otro modo, parte de estas tragedias puede evitarse, siempre que se detecte y se acompañe a tiempo.",
      "## Por qué los adolescentes están tan expuestos",
      "La adolescencia concentra los cambios: físicos, emocionales y sociales, exploración de la identidad, presión de los pares. La OMS cita también la pobreza, la violencia — en particular la violencia sexual y el acoso — y una crianza severa entre los riesgos conocidos. Cuantos más factores de riesgo se acumulan, mayor puede ser el impacto sobre la salud mental. A la inversa, un entorno protector y favorable en la familia, la escuela y la comunidad desempeña un papel determinante.",
      "## Actuar pronto: lo que recomienda la OMS",
      "Para la OMS, la respuesta tiene tres ejes: promover el aprendizaje socioemocional y el bienestar psicológico, detectar pronto los trastornos y priorizar los enfoques no farmacológicos, respetando los derechos del niño. La iniciativa « Helping Adolescents Thrive » (HAT), impulsada conjuntamente por la OMS y UNICEF, ayuda a los países a reforzar sus políticas y programas. El mensaje es claro: esperar a que « se pase » no es una estrategia. Escuchar, detectar, orientar: mucho se decide en la adolescencia.",
      "**Fuentes:**\n[1] Organización Mundial de la Salud (OMS). « Salud mental de los adolescentes », nota descriptiva, 1 de septiembre de 2025. https://www.who.int/es/news-room/fact-sheets/detail/adolescent-mental-health\n[2] Institute for Health Metrics and Evaluation (IHME). *Global Burden of Disease (GBD) 2021*, base de datos en línea, Seattle, 2024 (datos citados por la OMS). https://vizhub.healthdata.org/gbd-results/",
    ],
  },
  {
    id: "sante-mentale-travail-oms",
    urlStatique: "sante-mentale-travail.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T15:00:00Z",
    dateModif: "2026-11-28T15:00:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c3/Depressed_middle-aged_businesswoman_working_late_at_night_struggles_with_tasks_in_front_of_laptop_while_holding_head_with_hands.jpg/1280px-Depressed_middle-aged_businesswoman_working_late_at_night_struggles_with_tasks_in_front_of_laptop_while_holding_head_with_hands.jpg",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Une professionnelle seule, tard le soir, devant son ordinateur portable, le visage dans les mains (CC BY 2.0 / Shixart1985, via Wikimedia Commons)",
    articlesSimilairesIds: ["stress-pas-toujours-ennemi", "sante-mentale-adolescents-oms"],
    motsCles: "santé mentale au travail, OMS, dépression, anxiété, absentéisme, risques psychosociaux, burn-out, bien-être au travail, Educa-Psy",
    titre: "12 milliards de journées de travail perdues chaque année : le prix silencieux de la dépression et de l'anxiété",
    resume: "C'est un absentéisme massif, mais invisible : selon l'OMS, la dépression et l'anxiété coûtent chaque année 12 milliards de journées de travail à l'économie mondiale — 1 000 milliards de dollars de productivité perdue.",
    contenu: [
      "Le calcul donne le vertige. À l'échelle mondiale, on estime que 12 milliards de journées de travail sont perdues chaque année à cause de la dépression et de l'anxiété, selon la fiche d'information de l'OMS sur la santé mentale au travail, mise à jour le 15 septembre 2026. Le coût : 1 000 milliards de dollars américains de productivité perdue — chaque année.",
      "## Un adulte en âge de travailler sur six est concerné",
      "En 2023, environ 16 % des adultes en âge de travailler vivaient avec un trouble mental, selon les estimations reprises par l'OMS. Près de 60 % de la population mondiale occupe un emploi : la santé mentale au travail n'est donc pas un sujet de niche, mais un enjeu qui traverse toutes les entreprises, toutes les administrations, tous les métiers. L'OMS rappelle qu'un travail décent peut protéger la santé mentale — revenu, sentiment de confiance et d'utilité, relations positives, routines structurées — mais que de mauvaises conditions produisent l'effet inverse.",
      "## Ce qui fragilise : surcharge, insécurité, harcèlement",
      "Parmi les risques psychosociaux recensés par l'OMS figurent les charges de travail excessives, les horaires longs ou rigides, le manque d'autonomie, l'insécurité de l'emploi et les rémunérations insuffisantes, mais aussi la violence, le harcèlement, la discrimination et le faible soutien des collègues ou de la hiérarchie. L'Organisation souligne en outre que plus de la moitié de la main-d'œuvre mondiale travaille dans l'économie informelle, sans protection réglementaire en matière de santé et de sécurité, souvent avec de longues heures et peu ou pas d'accès aux protections sociales ou financières.",
      "## Ce que les employeurs peuvent réellement changer",
      "L'OMS ne se contente pas de constater. Ses lignes directrices sur la santé mentale au travail recommandent notamment de former les managers à repérer un collaborateur en détresse et à y répondre, de former les travailleurs pour améliorer les connaissances et réduire la stigmatisation, et d'aménager concrètement le travail : horaires flexibles, temps supplémentaire pour certaines tâches, programmes de retour progressif après un arrêt lié à la santé mentale. Le message adressé aux dirigeants comme aux États est limpide : prévenir coûte infiniment moins cher que de perdre des milliards de journées.",
      "**Sources :**\n[1] Organisation mondiale de la Santé (OMS). « Mental health at work » (La santé mentale au travail), fiche d'information, mise à jour du 15 septembre 2026. https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work\n[2] Organisation mondiale de la Santé (OMS). *WHO guidelines on mental health at work* (Lignes directrices de l'OMS sur la santé mentale au travail), Genève, 2022 — recommandations présentées dans la fiche d'information ci-dessus.",
    ],
    titre_en: "12 Billion Working Days Lost Every Year: The Silent Price of Depression and Anxiety",
    resume_en: "It is mass absenteeism, but invisible: according to the WHO, depression and anxiety cost the global economy 12 billion working days every year — US$ 1 trillion in lost productivity.",
    contenu_en: [
      "The arithmetic is staggering. Globally, an estimated 12 billion working days are lost every year to depression and anxiety, according to the WHO fact sheet on mental health at work, updated on 15 September 2026. The cost: US$ 1 trillion in lost productivity — every year.",
      "## One in six working-age adults is affected",
      "In 2023, an estimated 16% of working-age adults were living with a mental disorder, according to estimates reported by the WHO. Almost 60% of the world's population is in work: mental health at work is therefore not a niche topic, but an issue that cuts across every company, administration and trade. The WHO notes that decent work can protect mental health — a livelihood, confidence and purpose, positive relationships, structured routines — but that poor conditions produce the opposite effect.",
      "## What undermines workers: overload, insecurity, harassment",
      "Psychosocial risks listed by the WHO include excessive workloads, long or inflexible hours, lack of control over one's work, job insecurity and inadequate pay, as well as violence, harassment, discrimination and limited support from colleagues or supervisors. The Organization also stresses that more than half of the global workforce works in the informal economy, with no regulatory protection for health and safety, often long hours and little or no access to social or financial protections.",
      "## What employers can actually change",
      "The WHO does not stop at diagnosis. Its guidelines on mental health at work recommend, among other things, training managers to recognize and respond to a supervisee in emotional distress, training workers to improve knowledge and reduce stigma, and concrete accommodations: flexible working hours, extra time to complete tasks, and phased return-to-work programmes after a mental-health-related absence. The message to leaders and governments alike is plain: prevention costs infinitely less than losing billions of days.",
      "**Sources:**\n[1] World Health Organization (WHO). 'Mental health at work', fact sheet, updated 15 September 2026. https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work\n[2] World Health Organization (WHO). *WHO guidelines on mental health at work*, Geneva, 2022 — recommendations presented in the fact sheet above.",
    ],
    titre_ht: "12 milya jounen travay pèdi chak ane : pri depresyon ak enkyetid peye an silans",
    resume_ht: "Se yon absanteyis masif, men envizib : dapre OMS, depresyon ak enkyetid fè ekonomi mondyal la pèdi 12 milya jounen travay chak ane — 1 000 milya dola pwodiktivite ki disparèt.",
    contenu_ht: [
      "Kalkil la bay vètij. Nan tout mond lan, yo estime 12 milya jounen travay pèdi chak ane akoz depresyon ak enkyetid, dapre fich enfòmasyon OMS sou sante mantal nan travay, ki te mete ajou 15 septanm 2026. Pri a : 1 000 milya dola ameriken pwodiktivite pèdi — chak ane.",
      "## Yon granmoun sou sis ki nan laj travay konsène",
      "An 2023, anviwon 16 % granmoun ki nan laj travay t ap viv ak yon twoub mantal, dapre estimasyon OMS rapòte yo. Prèske 60 % popilasyon mondyal la gen yon travay : sante mantal nan travay se pa yon ti sijè, se yon kesyon ki travèse tout antrepriz, tout administrasyon, tout metye. OMS raple yon travay desan ka pwoteje sante mantal — mwayen pou viv, konfyans, relasyon pozitif, woutin — men move kondisyon bay efè kontrè a.",
      "## Sa k fragilize : sichaj, ensekirite, asèlman",
      "Pami risk psikososyal OMS resanse yo gen chay travay eksesif, orè long oswa rijid, mank otonomi, ensekirite travay ak salè ki pa sifi, men tou vyolans, asèlman, diskriminasyon ak ti sipò kòlèg oswa siperyè. Òganizasyon an presize tou plis pase mwatye men-dèv mondyal la travay nan ekonomi enfòmèl, san pwoteksyon reglemantè pou sante ak sekirite, souvan ak anpil èdtan epi ti kras oswa okenn aksè a pwoteksyon sosyal.",
      "## Sa patwon yo ka chanje tout bon",
      "OMS pa rete sou konsta a. Rekòmandasyon li yo sou sante mantal nan travay konseye, pami lòt bagay, fòme manadjè yo pou yo repere yon kolaboratè an detrès epi reponn, fòme travayè yo pou amelyore konesans epi diminye estigma, epi amenaje travay la konkrètman : orè fleksib, tan siplemantè pou sèten tach, pwogram retou pwogresif apre yon arè ki lye ak sante mantal. Mesaj la klè : prevansyon koute enfinitman mwens chè pase pèdi milya jounen.",
      "**Sous :**\n[1] Òganizasyon Mondyal Lasante (OMS). « Mental health at work » (Sante mantal nan travay), fich enfòmasyon, mete ajou 15 septanm 2026. https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work\n[2] Òganizasyon Mondyal Lasante (OMS). *WHO guidelines on mental health at work*, Jenèv, 2022 — rekòmandasyon yo prezante nan fich ki anwo a.",
    ],
    titre_es: "12 000 millones de jornadas laborales perdidas cada año: el precio silencioso de la depresión y la ansiedad",
    resume_es: "Es un absentismo masivo, pero invisible: según la OMS, la depresión y la ansiedad cuestan cada año 12 000 millones de jornadas de trabajo a la economía mundial — 1 billón de dólares de productividad perdida.",
    contenu_es: [
      "El cálculo produce vértigo. A nivel mundial, se estima que cada año se pierden 12 000 millones de jornadas de trabajo a causa de la depresión y la ansiedad, según la nota descriptiva de la OMS sobre salud mental en el trabajo, actualizada el 15 de septiembre de 2026. El coste: 1 billón de dólares estadounidenses de productividad perdida — cada año.",
      "## Uno de cada seis adultos en edad de trabajar está afectado",
      "En 2023, alrededor del 16 % de los adultos en edad de trabajar vivía con un trastorno mental, según las estimaciones recogidas por la OMS. Casi el 60 % de la población mundial tiene un empleo: la salud mental en el trabajo no es, por tanto, un tema menor, sino una cuestión que atraviesa todas las empresas, administraciones y oficios. La OMS recuerda que un trabajo decente puede proteger la salud mental — medios de vida, confianza, relaciones positivas, rutinas estructuradas —, pero que las malas condiciones producen el efecto contrario.",
      "## Lo que fragiliza: sobrecarga, inseguridad, acoso",
      "Entre los riesgos psicosociales enumerados por la OMS figuran las cargas de trabajo excesivas, los horarios largos o rígidos, la falta de autonomía, la inseguridad laboral y una remuneración insuficiente, pero también la violencia, el acoso, la discriminación y el escaso apoyo de colegas o superiores. La Organización subraya además que más de la mitad de la mano de obra mundial trabaja en la economía informal, sin protección reglamentaria en materia de salud y seguridad, a menudo con jornadas largas y poco o ningún acceso a protecciones sociales o financieras.",
      "## Lo que los empleadores pueden cambiar de verdad",
      "La OMS no se limita a constatar. Sus directrices sobre salud mental en el trabajo recomiendan, entre otras cosas, formar a los mandos para reconocer a un colaborador en situación de malestar y responder a ello, formar a los trabajadores para mejorar los conocimientos y reducir la estigmatización, y adaptar concretamente el trabajo: horarios flexibles, tiempo adicional para ciertas tareas y programas de reincorporación progresiva tras una baja relacionada con la salud mental. El mensaje a dirigentes y Estados es diáfano: prevenir cuesta infinitamente menos que perder miles de millones de jornadas.",
      "**Fuentes:**\n[1] Organización Mundial de la Salud (OMS). « Salud mental en el trabajo », nota descriptiva, actualizada el 15 de septiembre de 2026. https://www.who.int/es/news-room/fact-sheets/detail/mental-health-at-work\n[2] Organización Mundial de la Salud (OMS). *Directrices de la OMS sobre salud mental en el trabajo*, Ginebra, 2022 — recomendaciones presentadas en la nota descriptiva anterior.",
    ],
  },
  {
    id: "harcelement-scolaire-unesco",
    urlStatique: "harcelement-scolaire-unesco.html",
    categorie: "Éducation",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-28T14:00:00Z",
    dateModif: "2026-11-28T14:00:00Z",
    image: "https://thumb.wikimedia.org/wikipedia/commons/thumb/a/a8/Anti-bullying_rally_in_Lansing_-_October_2011_-_02.jpg/1280px-Anti-bullying_rally_in_Lansing_-_October_2011_-_02.jpg",
    imageWidth: 1280,
    imageHeight: 914,
    imageAlt: "Rassemblement en faveur d'une législation contre le harcèlement scolaire au Capitole du Michigan, Lansing, le 8 octobre 2011 (CC BY-SA 3.0 / Equality Michigan, via Wikimedia Commons)",
    articlesSimilairesIds: ["devoirs-utiles-ou-pas-recherches", "sante-mentale-adolescents-oms"],
    motsCles: "harcèlement scolaire, UNESCO, violence à l'école, cyberharcèlement, élèves, éducation, santé mentale, Educa-Psy",
    titre: "Un élève sur trois est harcelé chaque mois : l'UNESCO tire la sonnette d'alarme",
    resume: "Un élève sur trois, chaque mois. Le harcèlement scolaire n'est pas une affaire de cour de récréation : c'est un phénomène mondial, documenté par l'UNESCO, qui abîme les apprentissages, la santé mentale — et parfois des vies.",
    contenu: [
      "Près d'un élève sur trois dans le monde déclare avoir été agressé physiquement au moins une fois au cours de l'année. Et chaque mois, le harcèlement touche un élève sur trois. Ces chiffres proviennent du rapport mondial de l'UNESCO « Apprendre et s'épanouir en sécurité », présenté en novembre 2024 à l'occasion de la Journée internationale contre la violence et le harcèlement en milieu scolaire. Le cyberharcèlement, lui, est de plus en plus répandu : il touche désormais un enfant sur dix, et il ne s'arrête plus aux portes de l'école — il se poursuit et s'amplifie en ligne.",
      "## Des conséquences qui dépassent les notes",
      "Les conséquences ne se mesurent pas seulement en résultats scolaires. Selon l'UNESCO, les victimes de harcèlement sont deux fois plus susceptibles de souffrir de solitude grave, d'insomnie et de pensées suicidaires. La violence à l'école affecte en outre de manière disproportionnée certains groupes d'élèves, en fonction de leur sexe, de leur statut socio-économique ou d'autres marqueurs identitaires : les filles restent particulièrement vulnérables aux violences basées sur le genre.",
      "## Seuls 32 États pleinement armés pour protéger les élèves",
      "Face à ce constat, l'arsenal juridique reste étonnamment mince : seuls 32 États — 16 % des pays — se sont dotés d'un cadre juridique complet pour lutter contre la violence à l'école. « À l'école, chaque enfant devrait se sentir respecté, accepté et en sécurité, afin de pouvoir apprendre et s'épanouir », a déclaré Audrey Azoulay, Directrice générale de l'UNESCO, en appelant à ériger cette lutte au rang de priorité éducative.",
      "## Une affaire d'école entière, pas seulement de victimes",
      "L'UNESCO promeut une approche qui implique toutes les parties prenantes : les élèves, les enseignants, les familles et la communauté locale dans son ensemble, pour créer des environnements d'apprentissage sûrs et respectueux. Politiques publiques, formation des enseignants, contenus éducatifs qui promeuvent la paix et le respect d'autrui : la réponse est collective ou ne sera pas. Instaurée par l'UNESCO en 2019, la Journée internationale contre la violence et le harcèlement en milieu scolaire se tient chaque premier jeudi du mois de novembre — un rappel annuel que derrière chaque statistique, il y a un enfant qui a besoin d'être protégé.",
      "**Sources :**\n[1] UNESCO. « Apprendre et s'épanouir en sécurité : mettre fin à la violence scolaire dans et par l'éducation » (*Safe to learn and thrive*), rapport publié en novembre 2024 — présenté par ONU Info, « Violences et harcèlement scolaires : un élève sur trois est harcelé chaque mois, l'UNESCO appelle à les protéger », 6 novembre 2024. https://news.un.org/fr/story/2024/11/1150361\n[2] UNESCO. *Au-delà des chiffres : en finir avec la violence et le harcèlement à l'école* (*Behind the numbers*), Paris, UNESCO, 2019. https://unesdoc.unesco.org/ark:/48223/pf0000368997",
    ],
    titre_en: "One in Three Students Is Bullied Every Month: UNESCO Sounds the Alarm",
    resume_en: "One in three students, every month. School bullying is not a playground matter: it is a worldwide phenomenon, documented by UNESCO, that damages learning, mental health — and sometimes lives.",
    contenu_en: [
      "Nearly one in three students worldwide says they have been physically attacked at least once during the year. And every month, bullying affects one in three students. These figures come from UNESCO's global report 'Safe to learn and thrive', presented in November 2024 for the International Day against Violence and Bullying at School. Cyberbullying, meanwhile, is increasingly widespread: it now affects one child in ten, and it no longer stops at the school gates — it continues and intensifies online.",
      "## Consequences that go far beyond grades",
      "The consequences are not measured in grades alone. According to UNESCO, victims of bullying are twice as likely to suffer from severe loneliness, insomnia and suicidal thoughts. Violence at school also disproportionately affects certain groups of students, depending on their sex, socio-economic status or other identity markers: girls remain particularly vulnerable to gender-based violence.",
      "## Only 32 states fully equipped to protect students",
      "Against this backdrop, the legal arsenal remains strikingly thin: only 32 states — 16% of countries — have a comprehensive legal framework to combat violence in schools. 'At school, every child should feel respected, accepted and safe, so that they can learn and thrive,' said Audrey Azoulay, Director-General of UNESCO, calling for this fight to become an educational priority.",
      "## A whole-school matter, not just a victims' matter",
      "UNESCO promotes an approach involving all stakeholders: students, teachers, families and the local community as a whole, to create safe and respectful learning environments. Public policies, teacher training, and curricula that promote peace and respect for others: the response is collective or it will not happen. Established by UNESCO in 2019, the International Day against Violence and Bullying at School is held every first Thursday of November — a yearly reminder that behind every statistic there is a child who needs protection.",
      "**Sources:**\n[1] UNESCO. 'Safe to learn and thrive: ending violence in and through education', report published in November 2024 — reported by UN News, 6 November 2024. https://news.un.org/en/story/2024/11/1150361\n[2] UNESCO. *Behind the numbers: ending school violence and bullying*, Paris, UNESCO, 2019. https://unesdoc.unesco.org/ark:/48223/pf0000368997",
    ],
    titre_ht: "Yon elèv sou twa sibi asèlman chak mwa : UNESCO ap tire sonèt alam la",
    resume_ht: "Yon elèv sou twa, chak mwa. Asèlman lekòl se pa yon afè lakou rekreyasyon : se yon fenomèn mondyal, UNESCO dokimante l, ki gate aprantisaj, sante mantal — epi pafwa lavi.",
    contenu_ht: [
      "Prèske yon elèv sou twa nan mond lan deklare yo te atake l fizikman omwen yon fwa pandan ane a. Epi chak mwa, asèlman touche yon elèv sou twa. Chif sa yo soti nan rapò mondyal UNESCO « Aprann epi epanwi an sekirite », yo te prezante an novanm 2024 nan okazyon Jounen entènasyonal kont vyolans ak asèlman nan anviwònman lekòl. Sibè-asèlman, li menm, ap gaye de pli zan pli : li touche kounye a yon timoun sou dis, epi li pa rete nan pòt lekòl la — li kontinye epi li anplifye an liy.",
      "## Konsekans ki depase nòt yo",
      "Konsekans yo pa mezire nan rezilta lekòl sèlman. Dapre UNESCO, viktim asèlman yo gen de fwa plis chans soufri solitid grav, lensomni ak lide swisid. Vyolans lekòl la touche tou sèten gwoup elèv yon fason dispropòsyone, selon sèks yo, estati sosyo-ekonomik yo oswa lòt makè idantite : tifi yo rete patikilyèman vilnerab a vyolans ki baze sou jan.",
      "## Se sèlman 32 Eta ki byen ame pou pwoteje elèv yo",
      "Devan konsta sa a, zouti jiridik yo rete etonanman fèb : se sèlman 32 Eta — 16 % peyi yo — ki gen yon kad jiridik konplè pou lite kont vyolans lekòl. « Nan lekòl, chak timoun ta dwe santi yo respekte, aksepte epi an sekirite, pou yo ka aprann epi epanwi », Audrey Azoulay, Direktris jeneral UNESCO, te deklare, pandan l ap mande pou lite sa a vin yon priyorite edikatif.",
      "## Yon afè tout lekòl la, pa sèlman viktim yo",
      "UNESCO ankouraje yon apwòch ki enplike tout aktè yo : elèv yo, anseyan yo, fanmi yo ak kominote lokal la an antye, pou kreye anviwònman aprantisaj ki an sekirite epi ki respekte moun. Politik piblik, fòmasyon anseyan, kontni edikatif ki ankouraje lapè ak respè pou lòt moun : repons la kolektif, oswa li pap fèt. UNESCO te kreye Jounen entènasyonal kont vyolans ak asèlman nan anviwònman lekòl an 2019 ; li fèt chak premye jedi mwa novanm — yon rapèl chak ane ke dèyè chak estatistik, gen yon timoun ki bezwen pwoteksyon.",
      "**Sous :**\n[1] UNESCO. « Aprann epi epanwi an sekirite : mete fen nan vyolans lekòl nan edikasyon epi atravè edikasyon », rapò ki te parèt an novanm 2024 — ONU Info te prezante l, 6 novanm 2024. https://news.un.org/fr/story/2024/11/1150361\n[2] UNESCO. *Au-delà des chiffres : en finir avec la violence et le harcèlement à l'école*, Pari, UNESCO, 2019. https://unesdoc.unesco.org/ark:/48223/pf0000368997",
    ],
    titre_es: "Uno de cada tres alumnos sufre acoso cada mes: la UNESCO da la voz de alarma",
    resume_es: "Uno de cada tres alumnos, cada mes. El acoso escolar no es un asunto de patio de recreo: es un fenómeno mundial, documentado por la UNESCO, que daña los aprendizajes, la salud mental — y a veces vidas.",
    contenu_es: [
      "Casi uno de cada tres alumnos en el mundo declara haber sido agredido físicamente al menos una vez durante el año. Y cada mes, el acoso afecta a uno de cada tres alumnos. Estas cifras proceden del informe mundial de la UNESCO « Aprender y prosperar en seguridad », presentado en noviembre de 2024 con motivo del Día Internacional contra la Violencia y el Acoso en la Escuela. El ciberacoso, por su parte, está cada vez más extendido: ya afecta a uno de cada diez niños, y ya no se detiene a las puertas de la escuela — continúa y se amplifica en línea.",
      "## Consecuencias que van más allá de las notas",
      "Las consecuencias no se miden solo en resultados escolares. Según la UNESCO, las víctimas de acoso tienen el doble de probabilidades de sufrir soledad grave, insomnio y pensamientos suicidas. La violencia en la escuela afecta además de manera desproporcionada a determinados grupos de alumnos, en función de su sexo, su condición socioeconómica u otros marcadores identitarios: las niñas siguen siendo especialmente vulnerables a la violencia de género.",
      "## Solo 32 Estados plenamente equipados para proteger a los alumnos",
      "Frente a este panorama, el arsenal jurídico sigue siendo sorprendentemente escaso: solo 32 Estados — el 16 % de los países — cuentan con un marco jurídico completo para luchar contra la violencia en la escuela. « En la escuela, cada niño debería sentirse respetado, aceptado y seguro, para poder aprender y prosperar », declaró Audrey Azoulay, Directora General de la UNESCO, al pedir que esta lucha se convierta en una prioridad educativa.",
      "## Un asunto de toda la escuela, no solo de las víctimas",
      "La UNESCO promueve un enfoque que implica a todas las partes interesadas: los alumnos, los docentes, las familias y la comunidad local en su conjunto, para crear entornos de aprendizaje seguros y respetuosos. Políticas públicas, formación del profesorado, contenidos educativos que promuevan la paz y el respeto a los demás: la respuesta es colectiva o no será. Instaurado por la UNESCO en 2019, el Día Internacional contra la Violencia y el Acoso en la Escuela se celebra cada primer jueves de noviembre — un recordatorio anual de que detrás de cada estadística hay un niño que necesita protección.",
      "**Fuentes:**\n[1] UNESCO. « Aprender y prosperar en seguridad: poner fin a la violencia en la educación y a través de ella », informe publicado en noviembre de 2024 — presentado por ONU Noticias, 6 de noviembre de 2024. https://news.un.org/es/story/2024/11/1150361\n[2] UNESCO. *Más allá de los números: poner fin a la violencia y el acoso en la escuela*, París, UNESCO, 2019. https://unesdoc.unesco.org/ark:/48223/pf0000368997",
    ],
  },
  {
    id: "gta-6-psychologie-attente-fievre",
    urlStatique: "gta-6-psychologie.html",
    categorie: "Psychologie",
    aLaUne: true,
    auteur: "Stanley Mazile",
    date: "2026-11-24T12:00:00Z",
    dateModif: "2026-11-24T12:00:00Z",
    image: "/images/gta6-lancement.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Panneau publicitaire annonçant la sortie de Grand Theft Auto VI le 19 novembre 2026 à New York (CC BY-SA 4.0 / Jakwaka)",
    articlesSimilairesIds: ["biais-psychologiques-cerveau"],
    motsCles: "GTA 6, Grand Theft Auto VI, psychologie, jeu vidéo, dopamine, flow, trouble du jeu vidéo OMS, violence jeux vidéo, Educa-Psy",
    titre: "GTA 6 : pourquoi le monde entier a attendu 13 ans — et ce que la psychologie nous dit de cette fièvre",
    resume: "Le 19 novembre 2026, des millions de joueurs ont enfin mis la main sur Grand Theft Auto VI, treize ans après l'épisode précédent. Files d'attente à minuit, congés posés au travail, record de ventes dès le premier jour : un jeu vidéo peut-il vraiment rendre les gens « fous » ? La psychologie a des réponses — plus nuancées, et plus intéressantes, que les polémiques.",
    contenu: [
      "Treize ans. C'est le temps écoulé entre GTA V (2013) et GTA VI, sorti le 19 novembre 2026 sur PlayStation 5 et Xbox Series après deux reports successifs. Selon Take-Two, la maison mère du studio Rockstar, le jeu a généré près de 3,8 milliards de dollars de ventes dès son premier jour — le plus grand lancement de l'histoire du divertissement. Derrière ces chiffres, il y a des mécanismes psychologiques que chacun peut reconnaître en soi.",
      "## 1. L'attente elle-même est un plaisir",
      "![Ocean Drive la nuit à Miami Beach, l'atmosphère néon Art déco qui inspire Vice City dans GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "Attendre un plaisir fait partie du plaisir. Les neurosciences distinguent le « vouloir » du « aimer » : l'anticipation mobilise la dopamine, le messager du désir, parfois plus intensément que la récompense elle-même. Treize ans d'attente, deux reports, des bandes-annonces disséquées image par image : chaque report, paradoxalement, a renforcé le désir au lieu de l'éteindre. C'est aussi l'effet de rareté — ce qui est difficile à obtenir semble plus précieux — et la nostalgie : beaucoup de joueurs ont grandi avec la série, et retrouver Vice City, la ville fictive inspirée de Miami, c'est retrouver une part de leur adolescence.",
      "## 2. Le besoin d'évasion, de liberté et de maîtrise",
      "![Joueur tenant une manette PlayStation 5 DualSense, support du lancement de GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Pourquoi un monde ouvert fascine-t-il autant ? La théorie de l'autodétermination, l'une des plus solides en psychologie de la motivation, identifie trois besoins fondamentaux : l'autonomie (choisir), la compétence (réussir) et le lien aux autres. Les jeux en monde ouvert les nourrissent tous : on va où l'on veut, on progresse, on partage l'expérience avec des millions d'autres joueurs. S'ajoute le « flow », cet état d'absorption totale décrit par le psychologue Mihaly Csikszentmihalyi, où le temps disparaît parce que le défi est exactement à la hauteur de nos capacités. Pour beaucoup, jouer après une journée difficile n'est pas une fuite pathologique : c'est une façon de récupérer un sentiment de contrôle que la vie réelle ne donne pas toujours.",
      "## 3. La violence dans les jeux rend-elle violent ? Ce que dit vraiment la science",
      "C'est la polémique qui accompagne chaque sortie de GTA depuis 1997. La réponse des chercheurs, après des décennies d'études, est plus prudente que les titres de presse. En 2019, une étude préenregistrée de l'université d'Oxford, portant sur des adolescents et leurs parents, n'a trouvé **aucun lien** entre le temps passé sur des jeux violents et les comportements agressifs. L'Association américaine de psychologie (APA), dans sa résolution révisée en 2020, reconnaît un lien faible avec des comportements agressifs mineurs (cris, bousculades), mais juge les preuves **insuffisantes** pour relier les jeux violents aux actes de violence grave. Le débat scientifique continue — certains travaux trouvent de petits effets à court terme — mais aucun consensus ne permet d'affirmer que jouer à GTA rend violent. Les chercheurs sérieux rappellent que la violence réelle a des causes bien documentées : pauvreté, accès aux armes, antécédents, entourage. Le jeu vidéo n'en fait pas partie de façon établie.",
      "## 4. Le vrai point de vigilance : quand le jeu prend toute la place",
      "Il existe pourtant un risque réel, reconnu par l'Organisation mondiale de la santé : le **trouble du jeu vidéo**, inscrit dans la Classification internationale des maladies (CIM-11). Il ne s'agit pas de jouer avec passion pendant un week-end de lancement : l'OMS parle de trouble uniquement lorsque la perte de contrôle sur le jeu dure depuis au moins douze mois et prend le pas sur le sommeil, le travail, la scolarité ou les relations proches. Pour la grande majorité des joueurs, l'enthousiasme retombe naturellement après quelques semaines ; le signal d'alerte apparaît lorsque l'écran cesse d'être un loisir choisi pour devenir le seul refuge contre l'ennui, l'anxiété ou la solitude.",
      "## Profiter de la sortie sans perdre l'équilibre",
      "La psychologie nous invite finalement à regarder cette fièvre mondiale avec lucidité plutôt qu'avec panique morale. L'attente collective autour de GTA 6 raconte surtout notre besoin d'histoires partagées, d'évasion et d'appartenance à une communauté. Comme pour tout loisir puissant, l'essentiel tient en une question simple : est-ce le jeu qui rythme vos journées, ou est-ce vous qui choisissez quand allumer — et quand éteindre — la console ?",
      "**Sources :**\n[1] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », *American Psychologist*, 71(8), p. 670-679.\n[2] Cialdini, R. B. (2007). *Influence et manipulation : la psychologie de la persuasion*, First Éditions (Principe de rareté).\n[3] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory and the Facilitation of Intrinsic Motivation, Social Development, and Well-Being », *American Psychologist*, 55(1), p. 68-78.\n[4] Csikszentmihalyi, M. (1990). *Flow: The Psychology of Optimal Experience*, Harper & Row.\n[5] Przybylski, A. K. & Weinstein, N. (2019). « Violent video game engagement is not associated with adolescents' aggressive behaviour: evidence from a registered report », *Royal Society Open Science*, 6(2), 171474.\n[6] American Psychological Association (2020). *APA Resolution on Violent Video Games*, février 2020.\n[7] Organisation mondiale de la santé (2019). *Classification internationale des maladies (CIM-11) : Trouble du jeu vidéo (6C51)*.\n[8] Take-Two Interactive / Rockstar Games (novembre 2026). Lancement mondial de *Grand Theft Auto VI* (19 novembre 2026)."
    ],
    titre_en: "GTA 6: Why the World Waited 13 Years — And What Psychology Tells Us About This Fever",
    resume_en: "On November 19, 2026, millions of players finally got their hands on Grand Theft Auto VI, thirteen years after GTA V. Midnight queues, days off work, record day-one sales: can a video game really drive people wild? Psychology offers sharper answers than moral panic.",
    contenu_en: [
      "Thirteen years. That is how long passed between GTA V (2013) and GTA VI, released on November 19, 2026 on PlayStation 5 and Xbox Series after two delays. According to Take-Two, Rockstar's parent company, the game generated nearly $3.8 billion in day-one sales — the biggest launch in entertainment history. Behind those numbers lie everyday psychological mechanisms anyone can recognize.",
      "## 1. Anticipation itself is a reward",
      "![Ocean Drive at night in Miami Beach, the neon Art Deco atmosphere inspiring Vice City in GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "Waiting for a pleasure is part of the pleasure. Neuroscience distinguishes « wanting » from « liking »: anticipation activates dopamine, the messenger of desire, sometimes more strongly than the reward itself. Thirteen years of waiting, two delays, trailers dissected frame by frame: paradoxically, each postponement fueled desire rather than killing it. Scarcity makes what is hard to get feel more valuable, while nostalgia reconnects players returning to Vice City with part of their youth.",
      "## 2. The need for escape, freedom, and mastery",
      "![Player holding a PlayStation 5 DualSense controller at the launch of GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Why do open worlds captivate so deeply? Self-determination theory, one of the most robust frameworks in motivational psychology, identifies three core needs: autonomy (choosing), competence (succeeding), and relatedness (connecting with others). Open-world games feed all three, reinforced by « flow », the state of total absorption described by psychologist Mihaly Csikszentmihalyi where challenge matches skill and time fades away.",
      "## 3. Does in-game violence cause real violence? What science actually says",
      "This debate has followed every GTA release since 1997. After decades of research, scientific findings are far more cautious than sensational headlines. A 2019 preregistered Oxford University study of adolescents and their parents found **no link** between time spent playing violent games and aggressive behavior. The American Psychological Association's revised 2020 resolution notes a weak association with minor aggressive behaviors while concluding evidence is **insufficient** to link violent video games to serious real-world violence.",
      "## 4. The real watchpoint: when gaming crowds out life",
      "There is nonetheless a recognized risk: **gaming disorder**, included in the World Health Organization's ICD-11. Enthusiastically playing on launch weekend is not a disorder; the WHO defines gaming disorder only when loss of control persists for at least twelve months and seriously impairs sleep, work, schooling, or close relationships.",
      "## Enjoying the release without losing balance",
      "Psychology invites us to look at this global craze with clarity rather than alarmism. The shared excitement around GTA 6 reflects our human appetite for collective stories, agency, and community. As with any absorbing pastime, the key question stays simple: are you choosing when to pick up — and put down — the controller?",
      "**Sources :**\n[1] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », *American Psychologist*, 71(8), p. 670-679.\n[2] Cialdini, R. B. (2007). *Influence: The Psychology of Persuasion*, Harper Business.\n[3] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory and the Facilitation of Intrinsic Motivation, Social Development, and Well-Being », *American Psychologist*, 55(1), p. 68-78.\n[4] Csikszentmihalyi, M. (1990). *Flow: The Psychology of Optimal Experience*, Harper & Row.\n[5] Przybylski, A. K. & Weinstein, N. (2019). « Violent video game engagement is not associated with adolescents' aggressive behaviour », *Royal Society Open Science*, 6(2), 171474.\n[6] American Psychological Association (2020). *APA Resolution on Violent Video Games*, February 2020.\n[7] World Health Organization (2019). *ICD-11: Gaming Disorder (6C51)*.\n[8] Take-Two Interactive / Rockstar Games (Nov 2026). Global launch of *Grand Theft Auto VI*."
    ],
    titre_ht: "GTA 6 : poukisa lemonn antye te tann 13 lane — ak sa sikoloji di nou sou lafyèv sa a",
    resume_ht: "19 novanm 2026, plizyè milyon jwè mete men yo finalman sou Grand Theft Auto VI, trèz lane apre GTA V. Liy atant a minwi, konje nan travay, rekò vant depi premye jou : kisa sikoloji esplike dèyè gwo pasyon sa a ?",
    contenu_ht: [
      "Trèz lane. Se tan ki pase ant GTA V (2013) ak GTA VI, ki sòti 19 novanm 2026 sou PlayStation 5 ak Xbox Series apre de rapò. Dapre Take-Two, jwèt la fè prèske 3,8 milya dola vant depi premye jou li. Dèyè chif sa yo, gen mekanis sikolojik tout moun ka rekonèt nan tèt yo.",
      "## 1. Atant lan li menm se yon plezi",
      "![Ocean Drive lannuit nan Miami Beach, anbyans ki enspire Vice City nan GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "Tann yon plezi fè pati plezi a. Nerosyans fè diferans ant « vle » ak « renmen » : antisipasyon an aktive dopamine, mesaje dezi a. Plis moun tann epi plis imaj yo ra, se plis dezi ak nostalji pou Vice City vin pi fò.",
      "## 2. Bezwen libète, evazyon ak metriz",
      "![Jwè ki kenbe yon manèt PlayStation 5 DualSense pou lansman GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "Teyori otodetèminasyon an idantifye twa bezwen debaz : otonomi, konpetans ak lyen ak lòt moun. Yon jwèt mond ouvè nourri tout twa, ansanm ak eta « flow » kote tan an sanble kanpe paske defi a adapte ak kapasite w.",
      "## 3. Èske vyolans nan jwèt videyo fè moun vyolan ? Repons syans lan",
      "An 2019, yon etid inivèsite Oxford pa jwenn **okenn lyen** ant tan jèn yo pase sou jwèt vyolan ak konpòtman agresif. Asosyasyon Ameriken Sikoloji (APA, 2020) estime prèv yo **ensifizan** pou lye jwèt videyo ak vyolans grav nan lavi reyèl.",
      "## 4. Pwen vijilans reyèl la : lè jwèt la pran tout plas la",
      "Òganizasyon Mondyal Lasante (OMS) rekonèt **twoub jwèt videyo a** (CIM-11) sèlman lè pèt kontwòl la dire plis pase douz mwa epi li deranje dòmi, travay, lekòl oswa relasyon fanmi. Pou pifò jwè yo, eksitasyon an desann natirèlman apre kèk semèn.",
      "## Pwofite lansman an san pèdi ekilib",
      "Lafyèv GTA 6 la montre bezwen nou genyen pou n pataje istwa ak yon kominote. Sa ki pi enpòtan an se chwazi ki lè pou w limen — ak ki lè pou w etenn — konsòl la.",
      "**Sources :**\n[1] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », *American Psychologist*, 71(8), p. 670-679.\n[2] Cialdini, R. B. (2007). *Influence et manipulation*, First Éditions.\n[3] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory », *American Psychologist*, 55(1), p. 68-78.\n[4] Csikszentmihalyi, M. (1990). *Flow: The Psychology of Optimal Experience*.\n[5] Przybylski, A. K. & Weinstein, N. (2019). *Royal Society Open Science*, 6(2), 171474.\n[6] American Psychological Association (2020). *APA Resolution on Violent Video Games*.\n[7] Organisation mondiale de la santé (2019). *CIM-11 : Trouble du jeu vidéo (6C51)*.\n[8] Take-Two Interactive / Rockstar Games (novanm 2026). Lansman *Grand Theft Auto VI*."
    ],
    titre_es: "GTA 6: por qué el mundo esperó 13 años — y qué dice la psicología sobre esta fiebre",
    resume_es: "El 19 de noviembre de 2026, millones de jugadores accedieron por fin a Grand Theft Auto VI, trece años después de GTA V. Filas a medianoche, permisos en el trabajo, récord histórico en el primer día: ¿qué explica la psicología detrás de este fenómeno?",
    contenu_es: [
      "Trece años. Ese es el tiempo transcurrido entre GTA V (2013) y GTA VI, lanzado el 19 de noviembre de 2026 en PlayStation 5 y Xbox Series tras dos aplazamientos. Según Take-Two, el juego superó los 3.800 millones de dólares en ventas en su primer día. Detrás de estas cifras actúan mecanismos psicológicos muy humanos.",
      "## 1. La propia espera es parte del placer",
      "![Ocean Drive de noche en Miami Beach, la atmósfera neón que inspira Vice City en GTA VI (CC BY-SA 4.0)](/images/gta6-vice-city-miami.webp)",
      "La neurociencia distingue entre « querer » y « gustar »: la anticipación activa la dopamina, a veces con más fuerza que la recompensa final. La escasez y la nostalgia por Vice City multiplicaron el deseo con cada retraso.",
      "## 2. Necesidad de evasión, libertad y dominio",
      "![Jugador sosteniendo un mando PlayStation 5 DualSense durante el lanzamiento de GTA VI (CC BY-SA 4.0)](/images/gta6-manette-ps5.webp)",
      "La teoría de la autodeterminación señala tres necesidades básicas: autonomía, competencia y vínculo social. Un mundo abierto alimenta las tres y favorece el estado de « flow » descrito por Mihaly Csikszentmihalyi.",
      "## 3. ¿La violencia en los videojuegos vuelve violentas a las personas?",
      "Un estudio preregistrado de la Universidad de Oxford (2019) no halló **ninguna relación** entre el tiempo dedicado a juegos violentos y conductas agresivas en adolescentes. La Asociación Estadounidense de Psicología (APA, 2020) concluye que las pruebas son **insuficientes** para vincular los videojuegos violentos con la violencia grave.",
      "## 4. El punto real de atención: cuando el juego ocupa todo el espacio",
      "La OMS reconoce el **trastorno por uso de videojuegos** (CIE-11) solo cuando la pérdida de control persiste al menos doce meses y perjudica el sueño, los estudios, el trabajo o las relaciones personales.",
      "## Disfrutar sin perder el equilibrio",
      "Más allá de la alarma moral, la fiebre por GTA 6 refleja nuestro deseo de historias compartidas y pertenencia. Lo esencial sigue siendo decidir cuándo encender — y cuándo apagar — la consola.",
      "**Sources :**\n[1] Berridge, K. C. & Robinson, T. E. (2016). « Liking, wanting, and the incentive-sensitization theory of addiction », *American Psychologist*, 71(8), p. 670-679.\n[2] Cialdini, R. B. (2007). *Influencia*, First Éditions.\n[3] Ryan, R. M. & Deci, E. L. (2000). « Self-Determination Theory », *American Psychologist*, 55(1), p. 68-78.\n[4] Csikszentmihalyi, M. (1990). *Flow: The Psychology of Optimal Experience*.\n[5] Przybylski, A. K. & Weinstein, N. (2019). *Royal Society Open Science*, 6(2), 171474.\n[6] American Psychological Association (2020). *APA Resolution on Violent Video Games*.\n[7] Organización Mundial de la Salud (2019). *CIE-11: Trastorno por uso de videojuegos (6C51)*.\n[8] Take-Two Interactive / Rockstar Games (noviembre de 2026). Lanzamiento de *Grand Theft Auto VI*."
    ]
  },
  {
    id: "biais-psychologiques-cerveau",
    urlStatique: "biais-psychologiques.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-24T00:00:00Z",
    dateModif: "2026-11-24T00:00:00Z",
    image: "/images/biais-psychologiques-couverture.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Pions d'échecs en noir et blanc illustrant les biais psychologiques et nos choix (CC BY-SA 4.0 / Dietmar Rabich)",
    articlesSimilairesIds: ["gta-6-psychologie-attente-fievre"],
    motsCles: "biais cognitifs, biais psychologiques, biais de confirmation, effet d'ancrage, Dunning-Kruger, psychologie, Educa-Psy",
    titre: "Pourquoi votre cerveau vous trompe : 5 biais psychologiques qui guident vos choix sans que vous le sachiez",
    resume: "Nous pensons décider en toute logique. La psychologie montre pourtant que notre cerveau prend des raccourcis — et que ces raccourcis faussent nos jugements, nos relations et nos décisions, chaque jour, sans que nous nous en rendions compte.",
    contenu: [
      "Vous avez déjà eu l'impression d'avoir « toujours raison » dans une discussion ? Ou acheté un produit parce que son prix barré donnait l'impression d'une affaire exceptionnelle ? Ce n'est pas un manque d'intelligence : ce sont des biais cognitifs, des mécanismes normaux du cerveau humain, étudiés par la psychologie depuis cinquante ans. En voici cinq, parmi les plus puissants — et comment les repérer.",
      "## 1. Le biais de confirmation : nous cherchons ce qui nous donne raison",
      "![Illustration du biais de confirmation : retenir les indices qui confirment nos croyances et ignorer les contradictions](/assets/aistudio/Biais_de_confirmation_12554662.svg)",
      "Notre cerveau retient facilement les informations qui confirment ce que nous pensons déjà, et écarte celles qui le contredisent. C'est pourquoi deux personnes peuvent regarder le même événement et en tirer des conclusions opposées, chacune sincèrement convaincue d'avoir « vu les faits ». Sur les réseaux sociaux, ce biais est amplifié : nous suivons des comptes qui pensent comme nous, et le monde semble soudain unanime.",
      "*Pour s'en protéger :* cherchez délibérément l'argument contraire le plus solide. Si vous ne pouvez pas le formuler, c'est que vous ne connaissez pas encore le sujet.",
      "## 2. L'effet d'ancrage : le premier chiffre décide des suivants",
      "Dans une expérience célèbre, des estimations variaient fortement selon un nombre présenté au hasard juste avant la question. Le premier chiffre entendu sert d'« ancre » : prix de départ d'une négociation, premier avis médical, première impression sur une personne. Tout ce qui suit est jugé par comparaison avec cette ancre, même quand elle n'a aucun rapport avec la réalité.",
      "*Pour s'en protéger :* avant toute décision importante, fixez votre propre estimation, par écrit, avant d'entendre celle des autres.",
      "## 3. Le biais de disponibilité : ce qui vient à l'esprit semble plus fréquent",
      "![Illustration du biais de disponibilité : un événement spectaculaire médiatisé paraît plus fréquent qu'un risque quotidien silencieux](/assets/aistudio/Biais_de_disponibilit__1e793a81.svg)",
      "Nous jugeons la fréquence d'un événement selon la facilité avec laquelle des exemples nous viennent en tête. Après avoir vu plusieurs reportages sur les accidents d'avion, nous surestimons leur risque, alors que la route reste bien plus dangereuse. Les faits divers spectaculaires occupent notre esprit, et les réalités silencieuses — souvent plus importantes — passent inaperçues.",
      "*Pour s'en protéger :* demandez-vous « combien de fois, réellement ? » et cherchez le chiffre avant de conclure.",
      "## 4. Le biais de négativité : le mauvais pèse plus lourd que le bon",
      "![Illustration du biais de négativité : une balance penchée du côté d'une critique lourde face à plusieurs éléments positifs](/assets/aistudio/Biais_de_n_gativit__2031562b.svg)",
      "Une critique nous marque plus que dix compliments. Une perte fait plus mal qu'un gain équivalent ne fait plaisir. Les psychologues l'ont démontré : « le mauvais est plus fort que le bon ». Ce biais protégeait nos ancêtres — mieux valait surestimer un danger que l'ignorer — mais il colore aujourd'hui notre humeur, nos relations et notre lecture de l'actualité.",
      "*Pour s'en protéger :* quand une journée vous semble « ratée », listez concrètement ce qui s'est bien passé. L'exercice semble simple ; il rééquilibre une comptabilité mentale naturellement faussée.",
      "## 5. L'effet Dunning-Kruger : moins on sait, plus on se croit compétent",
      "![Illustration de l'effet Dunning-Kruger : courbe reliant la confiance et la compétence réelle](/assets/aistudio/Effet_Dunning-Kruger_a0d47c50.svg)",
      "Les chercheurs David Dunning et Justin Kruger ont montré que les personnes les moins compétentes dans un domaine surestiment le plus leurs capacités — parce que les connaissances qui leur manquent sont précisément celles qui leur permettraient de mesurer leur ignorance. À l'inverse, les vrais experts doutent davantage, car ils voient la complexité du sujet.",
      "*Pour s'en protéger :* considérez le doute non comme une faiblesse, mais comme un signe de lucidité. Et méfiez-vous des certitudes immédiates — les vôtres comme celles des autres.",
      "## Connaître ses biais ne les supprime pas — mais cela change tout",
      "On ne « désactive » pas un biais cognitif comme on éteint une lumière : ces mécanismes sont le prix d'un cerveau rapide et efficace. Mais les connaître permet de ralentir au bon moment, de poser une question de plus avant de juger, de décider ou de partager une information. La première étape de la pensée critique n'est pas de se méfier des autres. C'est de se méfier, un peu, de soi-même.",
      "**Sources :**\n[1] Tversky, A. & Kahneman, D. (1974). « Judgment under Uncertainty: Heuristics and Biases », *Science*, 185(4157), p. 1124-1131.\n[2] Kahneman, D. (2011). *Système 1 / Système 2 : les deux vitesses de la pensée*, Flammarion.\n[3] Nickerson, R. S. (1998). « Confirmation Bias: A Ubiquitous Phenomenon in Many Guises », *Review of General Psychology*, 2(2), p. 175-220.\n[4] Baumeister, R. F., Bratslavsky, E., Finkenauer, C. & Vohs, K. D. (2001). « Bad Is Stronger Than Good », *Review of General Psychology*, 5(4), p. 323-370.\n[5] Kruger, J. & Dunning, D. (1999). « Unskilled and Unaware of It », *Journal of Personality and Social Psychology*, 77(6), p. 1121-1134."
    ],
    titre_en: "Why Your Brain Tricks You: 5 Psychological Biases Guiding Your Choices Without You Knowing",
    resume_en: "We think we decide through pure logic. Yet psychology shows our brain takes shortcuts — and those shortcuts distort our judgments, relationships, and everyday decisions without us realizing it.",
    contenu_en: [
      "Have you ever felt like you are « always right » in an argument? Or bought something because its crossed-out original price made it look like an unmissable deal? That is not a lack of intelligence: those are cognitive biases, normal mechanisms of the human brain studied in psychology for fifty years. Here are five of the most powerful — and how to spot them.",
      "## 1. Confirmation bias: we look for what proves us right",
      "![Illustration of confirmation bias: retaining evidence that confirms existing beliefs while ignoring contradictions](/assets/aistudio/Biais_de_confirmation_12554662.svg)",
      "Our brain easily remembers information that confirms what we already believe and discards whatever contradicts it. That is why two people can watch the same event and reach opposite conclusions, each sincerely convinced they simply « saw the facts ». On social media, this bias is amplified: we follow accounts that think like us, and the world suddenly seems unanimous.",
      "*How to protect yourself:* deliberately look for the strongest counterargument. If you cannot articulate it, you do not truly know the subject yet.",
      "## 2. The anchoring effect: the first number shapes every estimate after it",
      "In a famous experiment, people's estimates shifted dramatically depending on a random number shown right before the question. The first figure you hear acts as an « anchor »: an opening negotiation price, a first medical opinion, a first impression of someone. Everything that follows is judged against that anchor, even when it has nothing to do with reality.",
      "*How to protect yourself:* before any major decision, write down your own estimate before hearing anyone else's.",
      "## 3. Availability bias: what comes to mind easily seems more frequent",
      "![Illustration of availability bias: dramatic news coverage makes rare events feel more common than quiet everyday risks](/assets/aistudio/Biais_de_disponibilit__1e793a81.svg)",
      "We judge how frequent an event is by how easily examples come to mind. After seeing several news reports on plane crashes, we overestimate their risk, even though road travel remains far more dangerous. Spectacular stories capture our attention while quiet realities — often much larger — go unnoticed.",
      "*How to protect yourself:* ask « how often, really? » and check the numbers before concluding.",
      "## 4. Negativity bias: the bad weighs heavier than the good",
      "![Illustration of negativity bias: a scale tipped heavily toward a single criticism against positive moments](/assets/aistudio/Biais_de_n_gativit__2031562b.svg)",
      "One criticism stays with us longer than ten compliments. A loss hurts more than an equal gain feels good. Psychologists have demonstrated it clearly: « bad is stronger than good ». This bias helped protect our ancestors — better to overestimate a threat than ignore it — yet today it colors our mood, our relationships, and how we read the news.",
      "*How to protect yourself:* when a day feels « ruined », concretely list what went well. The exercise sounds simple; it rebalances a naturally skewed mental ledger.",
      "## 5. The Dunning-Kruger effect: the less we know, the more competent we think we are",
      "![Illustration of the Dunning-Kruger effect: confidence curve relative to actual competence](/assets/aistudio/Effet_Dunning-Kruger_a0d47c50.svg)",
      "Researchers David Dunning and Justin Kruger showed that people who are least skilled in a field overestimate their abilities the most — because the very knowledge they lack is what they would need to recognize their own blind spots. Conversely, true experts doubt more because they see the full complexity of the subject.",
      "*How to protect yourself:* treat doubt not as a weakness, but as a sign of clarity. And be wary of instant certainty — both yours and everyone else's.",
      "## Knowing your biases does not erase them — yet it changes everything",
      "You cannot « turn off » a cognitive bias like flipping a light switch: these shortcuts are the price of a fast, efficient brain. Recognizing them, however, helps you pause at the right moment and ask one more question before judging, deciding, or sharing information. The first step of critical thinking is not distrusting others. It is gently questioning yourself.",
      "**Sources :**\n[1] Tversky, A. & Kahneman, D. (1974). « Judgment under Uncertainty: Heuristics and Biases », *Science*, 185(4157), p. 1124-1131.\n[2] Kahneman, D. (2011). *Thinking, Fast and Slow*, Farrar, Straus and Giroux.\n[3] Nickerson, R. S. (1998). « Confirmation Bias: A Ubiquitous Phenomenon in Many Guises », *Review of General Psychology*, 2(2), p. 175-220.\n[4] Baumeister, R. F., Bratslavsky, E., Finkenauer, C. & Vohs, K. D. (2001). « Bad Is Stronger Than Good », *Review of General Psychology*, 5(4), p. 323-370.\n[5] Kruger, J. & Dunning, D. (1999). « Unskilled and Unaware of It », *Journal of Personality and Social Psychology*, 77(6), p. 1121-1134."
    ],
    titre_ht: "Poukisa sèvo ou twonpe ou : 5 pyèj sikolojik ki gide chwa ou san ou pa konnen",
    resume_ht: "Nou panse nou pran desizyon ak tout lojik nou. Poutan sikoloji montre sèvo nou pran chemen kout — e chemen kout sa yo fòse jijman nou, relasyon nou ak desizyon nou chak jou san nou pa rann nou kont.",
    contenu_ht: [
      "Èske ou janm santi ou « toujou gen rezon » nan yon diskisyon ? Oswa ou achte yon bagay paske pri ki bare a te fè ou panse se yon bon okazyon ? Sa pa vle di ou manke entèlijans : se pyèj kognitif yo ye, mekanis nòmal sèvo moun nan, sikoloji ap etidye depi senkant lane. Men senk ladan yo ki pi fò — ak fason pou ou rekonèt yo.",
      "## 1. Pyèj konfimasyon an : nou chèche sa ki ban nou rezon",
      "![Ilistrasyon pyèj konfimasyon : kenbe sa ki konfime sa nou panse deja epi mete sa ki kontredi l sou kote](/assets/aistudio/Biais_de_confirmation_12554662.svg)",
      "Sèvo nou kenbe fasil enfòmasyon ki konfime sa nou panse deja, epi li mete sou kote sa ki kontredi yo. Se poutèt sa de moun kapab gade menm evènman an epi rive nan de konklizyon opoze, chak grenn konvenki yo « wè reyalite a ». Sou rezo sosyal yo, pyèj sa a vin pi fò toujou : nou suiv kont ki panse menm jan ak nou.",
      "*Pou pwoteje tèt ou :* chèche espre agiman kontrè ki pi solid la. Si ou pa ka esplike l, se paske ou poko konnen sijè a byen.",
      "## 2. Efè lank lan : premye chif la deside tout lòt yo",
      "Nan yon eksperyans selèb, estimasyon moun yo te chanje anpil selon yon chif yo te montre yo pa aza jis anvan kesyon an. Premye chif nou tande a sèvi kòm yon « lank » : premye pri nan yon negosyasyon, premye avi medikal, premye enpresyon sou yon moun. Tout sa ki vini apre mezire pa rapò ak lank sa a.",
      "*Pou pwoteje tèt ou :* anvan nenpòt desizyon enpòtan, ekri pwòp estimasyon pa ou anvan ou tande pa lòt moun.",
      "## 3. Pyèj disponiblite a : sa ki vin nan tèt nou vit parèt pi souvan",
      "![Ilistrasyon pyèj disponiblite : yon evènman espektakilè nan medya parèt pi souvan pase yon danje chak jou](/assets/aistudio/Biais_de_disponibilit__1e793a81.svg)",
      "Nou jije frekans yon evènman selon jan egzanp yo vin nan tèt nou fasil. Apre nou fin wè plizyè repòtaj sou aksidan avyon, nou panse risk la pi wo, alòske wout la rete pi danjere anpil. Evènman espektakilè yo pran tout plas nan lespri nou.",
      "*Pou pwoteje tèt ou :* mande tèt ou « konbyen fwa toutbon ? » epi chèche chif reyèl yo anvan ou konkli.",
      "## 4. Pyèj negativite a : sa ki mal peze pi lou pase sa ki bon",
      "![Ilistrasyon pyèj negativite : balans ki panche bò yon sèl kritik devan plizyè bagay pozitif](/assets/aistudio/Biais_de_n_gativit__2031562b.svg)",
      "Yon sèl kritik make nou pi plis pase dis konpliman. Yon pèt fè nou pi mal pase yon genyen menm valè a fè nou plezi. Sikològ yo pwouve l : « sa ki mal pi fò pase sa ki bon ». Pyèj sa a te pwoteje zansèt nou yo kont danje, men jodi a li chanje imè nou ak fason nou wè lavi a.",
      "*Pou pwoteje tèt ou :* lè yon jounen parèt « rate », ekri konkrètman sa ki te mache byen. Egzèsis sa a remete balans lan nan plas li.",
      "## 5. Efè Dunning-Kruger la : mwens ou konnen, plis ou kwè ou konpetan",
      "![Ilistrasyon efè Dunning-Kruger : koub konfyans ak eksperyans reyèl](/assets/aistudio/Effet_Dunning-Kruger_a0d47c50.svg)",
      "Chèchè David Dunning ak Justin Kruger montre moun ki mwens konpetan nan yon domèn souzestime limit yo pi plis — paske konesans ki manke yo a se egzakteman sa ki t ap pèmèt yo mezire inyorans yo. Okontrè, vrè ekspè yo doute plis paske yo wè konpleksite sijè a.",
      "*Pou pwoteje tèt ou :* wè dout la non pa kòm yon feblès, men kòm yon siy lisidite. Epi veye sètiti twò rapid yo.",
      "## Konnen pyèj ou yo pa efase yo — men sa chanje tout bagay",
      "Nou pa ka « etenn » yon pyèj kognitif tankou yon limyè : mekanis sa yo se pri yon sèvo ki travay vit. Men konnen yo pèmèt nou ralanti nan bon moman an epi poze yon kesyon anplis anvan nou jije oswa deside. Premye pa lespri kritik la se pa mefye lòt moun. Se veye tèt pa nou tou.",
      "**Sources :**\n[1] Tversky, A. & Kahneman, D. (1974). « Judgment under Uncertainty: Heuristics and Biases », *Science*, 185(4157), p. 1124-1131.\n[2] Kahneman, D. (2011). *Système 1 / Système 2 : les deux vitesses de la pensée*, Flammarion.\n[3] Nickerson, R. S. (1998). « Confirmation Bias: A Ubiquitous Phenomenon in Many Guises », *Review of General Psychology*, 2(2), p. 175-220.\n[4] Baumeister, R. F., Bratslavsky, E., Finkenauer, C. & Vohs, K. D. (2001). « Bad Is Stronger Than Good », *Review of General Psychology*, 5(4), p. 323-370.\n[5] Kruger, J. & Dunning, D. (1999). « Unskilled and Unaware of It », *Journal of Personality and Social Psychology*, 77(6), p. 1121-1134."
    ],
    titre_es: "Por qué tu cerebro te engaña: 5 sesgos psicológicos que guían tus decisiones sin que lo sepas",
    resume_es: "Creemos decidir con pura lógica. Sin embargo, la psicología demuestra que nuestro cerebro toma atajos que distorsionan nuestros juicios, relaciones y decisiones cada día sin que lo notemos.",
    contenu_es: [
      "¿Alguna vez sentiste que « siempre tienes razón » en una discusión? ¿O compraste un producto porque su precio tachado parecía una ganga imperdible? No es falta de inteligencia: son sesgos cognitivos, mecanismos normales del cerebro humano estudiados por la psicología desde hace cincuenta años. Aquí tienes cinco de los más poderosos y cómo detectarlos.",
      "## 1. El sesgo de confirmación: buscamos lo que nos da la razón",
      "![Ilustración del sesgo de confirmación: retener lo que confirma nuestras creencias e ignorar las contradicciones](/assets/aistudio/Biais_de_confirmation_12554662.svg)",
      "Nuestro cerebro recuerda con facilidad la información que confirma lo que ya pensamos y descarta lo que lo contradice. Por eso dos personas pueden ver el mismo hecho y sacar conclusiones opuestas. En redes sociales este sesgo se amplifica: seguimos cuentas que piensan como nosotros.",
      "*Para protegerte:* busca deliberadamente el argumento contrario más sólido. Si no puedes formularlo, aún no dominas el tema.",
      "## 2. El efecto de anclaje: la primera cifra decide las siguientes",
      "En un experimento célebre, las estimaciones variaban según un número mostrado al azar justo antes de la pregunta. La primera cifra sirve de « ancla »: el precio inicial de una negociación o una primera impresión. Todo lo demás se juzga en comparación con esa ancla.",
      "*Para protegerte:* antes de una decisión importante, anota tu propia estimación por escrito antes de escuchar la de otros.",
      "## 3. El sesgo de disponibilidad: lo que viene rápido a la mente parece más frecuente",
      "![Ilustración del sesgo de disponibilidad: un suceso mediático espectacular parece más frecuente que un riesgo cotidiano](/assets/aistudio/Biais_de_disponibilit__1e793a81.svg)",
      "Juzgamos la frecuencia de un evento según la facilidad con la que recordamos ejemplos. Tras ver noticias sobre accidentes aéreos, sobreestimamos su riesgo, aunque la carretera sigue siendo mucho más peligrosa.",
      "*Para protegerte:* pregúntate « ¿con qué frecuencia ocurre realmente? » y busca los datos antes de concluir.",
      "## 4. El sesgo de negatividad: lo malo pesa más que lo bueno",
      "![Ilustración del sesgo de negatividad: una balanza inclinada hacia una crítica frente a varios momentos positivos](/assets/aistudio/Biais_de_n_gativit__2031562b.svg)",
      "Una crítica nos marca más que diez elogios. Una pérdida duele más de lo que alegra una ganancia equivalente. Los psicólogos lo demostraron: « lo malo es más fuerte que lo bueno ». Este sesgo protegía a nuestros ancestros del peligro, pero hoy tiñe nuestro ánimo y nuestra lectura de la actualidad.",
      "*Para protegerte:* cuando un día te parezca « perdido », anota concretamente qué salió bien. Ayuda a reequilibrar la balanza mental.",
      "## 5. El efecto Dunning-Kruger: cuanto menos sabemos, más competentes nos creemos",
      "![Ilustración del efecto Dunning-Kruger: curva entre confianza y competencia real](/assets/aistudio/Effet_Dunning-Kruger_a0d47c50.svg)",
      "Los investigadores David Dunning y Justin Kruger demostraron que las personas menos competentes en un área sobreestiman más sus capacidades, porque les faltan precisamente los conocimientos para medir lo que ignoran. En cambio, los verdaderos expertos dudan más porque ven la complejidad del tema.",
      "*Para protegerte:* considera la duda no como debilidad, sino como señal de lucidez, y desconfía de las certezas inmediatas.",
      "## Conocer tus sesgos no los elimina, pero lo cambia todo",
      "No se « apaga » un sesgo cognitivo como una luz: son el precio de un cerebro rápido. Conocerlos permite frenar a tiempo y hacer una pregunta más antes de juzgar o decidir. El primer paso del pensamiento crítico es cuestionarse un poco a uno mismo.",
      "**Sources :**\n[1] Tversky, A. & Kahneman, D. (1974). « Judgment under Uncertainty: Heuristics and Biases », *Science*, 185(4157), p. 1124-1131.\n[2] Kahneman, D. (2011). *Pensar rápido, pensar despacio*, Debate.\n[3] Nickerson, R. S. (1998). « Confirmation Bias: A Ubiquitous Phenomenon in Many Guises », *Review of General Psychology*, 2(2), p. 175-220.\n[4] Baumeister, R. F., Bratslavsky, E., Finkenauer, C. & Vohs, K. D. (2001). « Bad Is Stronger Than Good », *Review of General Psychology*, 5(4), p. 323-370.\n[5] Kruger, J. & Dunning, D. (1999). « Unskilled and Unaware of It », *Journal of Personality and Social Psychology*, 77(6), p. 1121-1134."
    ]
  },
  {
    id: "pourquoi-difficile-changer-habitude",
    urlStatique: "changer-une-habitude.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-25T16:00:00Z",
    dateModif: "2026-11-25T16:00:00Z",
    image: "/images/changer-habitude.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Tasse de café, carnet de suivi quotidien et stylo sur un bureau en bois (CC0 / Thought Catalog)",
    articlesSimilairesIds: ["dormir-pour-apprendre-sommeil-memoire", "biais-psychologiques-cerveau"],
    motsCles: "habitudes, psychologie comportementale, changer une habitude, automatisme, cerveau, motivation, méthode, Educa-Psy",
    titre: "Pourquoi il est si difficile de changer une habitude",
    resume: "On sait ce qu'il faudrait faire. On ne le fait pas. Ce n'est pas un manque de volonté : c'est le fonctionnement normal du cerveau.",
    contenu: [
      "Une habitude est un raccourci. Quand un comportement se répète dans le même contexte — le café du matin, le téléphone avant de dormir —, le cerveau l'automatise pour économiser son énergie. Au bout d'un certain temps, ce n'est plus une décision : c'est le contexte qui déclenche le geste, sans passer par la réflexion.",
      "## Pourquoi la volonté seule s'épuise",
      "C'est pourquoi la volonté seule échoue si souvent. Elle demande un effort constant, alors que l'habitude, elle, ne demande rien. Les recherches en psychologie montrent qu'un comportement devient automatique en moyenne après plusieurs semaines de répétition régulière — entre 18 et 254 jours selon les études et la complexité du geste. La fourchette est large, mais le principe est stable : c'est la répétition, pas l'intensité, qui crée l'automatisme.",
      "## Trois leviers qui fonctionnent mieux que la motivation",
      "Trois leviers fonctionnent mieux que la motivation. D'abord, **changer le contexte** : il est plus facile de ne plus grignoter devant la télévision si l'on change de place ou de rituel. Ensuite, **remplacer plutôt que supprimer** : le cerveau abandonne mal un vide, mais il accepte un échange — une marche de dix minutes à la place de la cigarette de la pause, par exemple. Enfin, **commencer ridiculement petit** : deux minutes de lecture plutôt qu'un chapitre. Un geste minuscule répété vaut mieux qu'un grand geste abandonné.",
      "Changer une habitude n'est donc pas une question de caractère. C'est une question de méthode — et de patience envers soi-même.",
      "**Sources :**\n[1] Lally, P., van Jaarsveld, C. H. M., Potts, H. W. W., & Wardle, J. (2010). « How are habits formed: Modelling habit formation in the real world », *European Journal of Social Psychology*, 40(6), 998-1009.\n[2] Wood, W., & Neal, D. T. (2009). « The habitual consumer », *Journal of Consumer Psychology*, 19(4), 579-592."
    ],
    titre_en: "Why It Is So Hard to Change a Habit",
    resume_en: "We know what we ought to do, yet we still fall back into old routines. That is not a lack of willpower: it is simply how the brain saves energy.",
    contenu_en: [
      "A habit is a shortcut. When a behavior repeats in the same setting — morning coffee, checking your phone before sleep — the brain automates it to conserve energy. Eventually, it is no longer a conscious choice: the cue triggers the action on its own.",
      "## Why willpower alone wears out",
      "That is why willpower fails so often. Willpower demands continuous effort, whereas a habit costs nothing. Research shows that a new behavior takes on average several weeks of regular repetition to become automatic — anywhere from 18 to 254 days depending on complexity. Consistency, not intensity, builds the shortcut.",
      "## Three levers stronger than motivation",
      "First, **change the context**: breaking a snacking habit is easier when you alter your seat or evening routine. Second, **replace rather than erase**: the brain dislikes a blank space, so swap a habit instead of leaving a void. Third, **start tiny**: read two pages instead of a chapter. A small action repeated beats an ambitious plan abandoned.",
      "Changing a habit is not a test of character — it is a question of design and patience.",
      "**Sources :**\n[1] Lally, P., van Jaarsveld, C. H. M., Potts, H. W. W., & Wardle, J. (2010). « How are habits formed: Modelling habit formation in the real world », *European Journal of Social Psychology*, 40(6), 998-1009.\n[2] Wood, W., & Neal, D. T. (2009). « The habitual consumer », *Journal of Consumer Psychology*, 19(4), 579-592."
    ],
    titre_ht: "Poukisa li tèlman difisil pou chanje yon abitid",
    resume_ht: "Nou konnen sa nou ta dwe fè, men nou pa fè l. Sa pa vle di nou manke volonte : se fason nòmal sèvo a fonksyone.",
    contenu_ht: [
      "Yon abitid se yon chemen kout. Lè yon jès repete nan menm sitiyasyon an — kafe maten oswa telefòn anvan dòmi — sèvo a otomatize l pou l ekonomize enèji.",
      "## Poukisa volonte sèl pa sifi",
      "Volonte mande efò tout tan, alòske abitid la pa mande anyen. Etid nan sikoloji montre yon nouvo konpòtman pran plizyè semèn repetisyon regilye pou l vin otomatik : se regilarite a ki kreye l.",
      "## Twa mwayen ki mache pi byen pase motivasyon",
      "Premyèman, **chanje kontèks la**. Dezyèmman, **ranplase olye ou retire toutafè**. Twazyèmman, **kòmanse tou piti** : de minit lekti chak jou pi itil pase yon gwo pwojè ou lage apre twa jou.",
      "Chanje yon abitid se yon kesyon metòd ak pasyans.",
      "**Sources :**\n[1] Lally, P. et al. (2010). *European Journal of Social Psychology*, 40(6), 998-1009.\n[2] Wood, W., & Neal, D. T. (2009). *Journal of Consumer Psychology*, 19(4), 579-592."
    ],
    titre_es: "Por qué cuesta tanto cambiar un hábito",
    resume_es: "Sabemos lo que deberíamos hacer, pero no lo hacemos. No es falta de voluntad: es la forma natural en que el cerebro ahorra energía.",
    contenu_es: [
      "Un hábito es un atajo mental. Cuando una conducta se repite en el mismo contexto, el cerebro la automatiza para ahorrar energía y el entorno pasa a disparar el gesto sin deliberación.",
      "## Por qué la fuerza de voluntad se agota",
      "La fuerza de voluntad exige esfuerzo continuo, mientras que el hábito funciona solo. La investigación muestra que automatizar una conducta requiere semanas de repetición constante.",
      "## Tres palancas más eficaces que la motivación",
      "Primero, **cambiar el contexto**. Segundo, **sustituir en lugar de suprimir**. Tercero, **empezar muy pequeño**: dos minutos al día superan a un gran propósito abandonado.",
      "Cambiar un hábito es cuestión de método y paciencia con uno mismo.",
      "**Sources :**\n[1] Lally, P. et al. (2010). *European Journal of Social Psychology*, 40(6), 998-1009.\n[2] Wood, W., & Neal, D. T. (2009). *Journal of Consumer Psychology*, 19(4), 579-592."
    ]
  },
  {
    id: "stress-pas-toujours-ennemi",
    urlStatique: "stress-pas-toujours-ennemi.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-25T14:00:00Z",
    dateModif: "2026-11-25T14:00:00Z",
    image: "/images/stress-energie.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Athlète concentré sur la ligne de départ prêt à s'élancer sur une piste (CC0 / William Stitt)",
    articlesSimilairesIds: ["dormir-pour-apprendre-sommeil-memoire", "pourquoi-difficile-changer-habitude"],
    motsCles: "stress, eustress, cortisol, stress chronique, psychologie, récupération, santé mentale, Educa-Psy",
    titre: "Le stress n'est pas toujours un ennemi",
    resume: "Le stress a mauvaise réputation. Pourtant, sans lui, nous ne passerions ni un examen, ni un entretien, ni même le seuil d'une scène.",
    contenu: [
      "Le stress est d'abord une réaction d'adaptation. Face à un défi, le corps libère de l'adrénaline et du cortisol : le cœur accélère, l'attention se resserre, l'énergie se mobilise. À dose modérée et pour une durée limitée, cette réaction améliore la performance. Les psychologues parlent d'une courbe en cloche : trop peu de stress, et l'on s'ennuie ; trop, et l'on sature ; entre les deux, une zone où l'on est concentré et efficace.",
      "## Le vrai danger : la durée sans répit",
      "Le problème n'est donc pas le stress lui-même, mais sa durée. Un stress qui ne retombe jamais — soucis financiers permanents, surcharge continue, insécurité — épuise l'organisme : troubles du sommeil, irritabilité, difficultés de concentration, baisse des défenses. C'est le stress chronique, pas le stress ponctuel, qui rend malade.",
      "## Changer de regard et apprendre à récupérer",
      "Autre découverte importante : la manière de percevoir le stress compte. Des études montrent que les personnes qui considèrent le stress comme un signal utile — « mon corps se prépare » — récupèrent mieux que celles qui le vivent uniquement comme une menace. Cela ne supprime pas les situations difficiles, mais cela change la réponse du corps.",
      "La bonne question n'est donc pas « comment ne plus jamais stresser ? », mais « comment récupérer entre deux efforts ? ». Le sommeil, l'activité physique, les pauses réelles et le soutien des proches sont les véritables antidotes.",
      "**Sources :**\n[1] Yerkes, R. M., & Dodson, J. D. (1908). « The relation of strength of stimulus to rapidity of habit-formation », *Journal of Comparative Neurology and Psychology*, 18(5), 459-482.\n[2] McEwen, B. S. (1998). « Stress, adaptation, and disease: Allostasis and allostatic load », *Annals of the New York Academy of Sciences*, 840, 33-44.\n[3] Jamieson, J. P., et al. (2010). « Turning the knots in your stomach into bows: Reappraising arousal improves performance on the GRE », *Journal of Experimental Psychology: General*, 139(2), 208-212."
    ],
    titre_en: "Why Stress Is Not Always Your Enemy",
    resume_en: "Stress has a bad reputation. Yet without a healthy dose of it, we would struggle to get through an exam, a job interview, or stepping onto a stage.",
    contenu_en: [
      "Stress is first an adaptive response. Faced with a challenge, the body releases adrenaline and cortisol, sharpening attention and mobilizing energy. In moderate, short bursts, stress actually improves focus and performance.",
      "## The real risk: chronic, unrelenting pressure",
      "The issue is not stress itself, but duration without recovery. Constant pressure with no off-switch wears down sleep, mood, concentration, and immunity. Chronic stress — not brief challenge — is what harms health.",
      "## Reframing stress and prioritizing recovery",
      "Research shows that viewing stress cues as the body preparing for action helps people recover faster than seeing them purely as a threat. The goal is never zero stress, but real recovery in between: sleep, movement, genuine breaks, and social support.",
      "**Sources :**\n[1] Yerkes, R. M., & Dodson, J. D. (1908). *Journal of Comparative Neurology and Psychology*, 18(5), 459-482.\n[2] McEwen, B. S. (1998). *Annals of the New York Academy of Sciences*, 840, 33-44.\n[3] Jamieson, J. P., et al. (2010). *Journal of Experimental Psychology: General*, 139(2), 208-212."
    ],
    titre_ht: "Estrès pa toujou yon lènmi",
    resume_ht: "Estrès gen move repitasyon. Poutan, san li, nou pa t ap ka ni pase yon egzamen, ni fè yon antretyen travay ak konsantrasyon.",
    contenu_ht: [
      "Estrès se dabò yon reaksyon adaptasyon kò a. Lè gen yon defi, adrenalin ak kòtizòl ede kè a ak lespri a mobilize enèji pou yon ti moman.",
      "## Vrè pwoblèm nan : lè estrès la pa janm desann",
      "Sa ki fatige kò a, se pa ti estrès kout la, men estrès kwonik ki dire san rete. Sa ka bay pwoblèm dòmi, enèvasyon ak fatig mantal.",
      "## Aprann rekipere ant de efò",
      "Wè estrès la kòm yon siy kò a ap prepare l ede n jere l pi byen. Dòmi, mouvman fizik, ti poz reyèl ak sipò fanmi oswa zanmi se pi bon remèd yo.",
      "**Sources :**\n[1] Yerkes, R. M., & Dodson, J. D. (1908).\n[2] McEwen, B. S. (1998).\n[3] Jamieson, J. P., et al. (2010)."
    ],
    titre_es: "El estrés no siempre es un enemigo",
    resume_es: "El estrés tiene mala fama. Sin embargo, en dosis moderadas y breves nos ayuda a concentrarnos ante un examen, una entrevista o un reto importante.",
    contenu_es: [
      "El estrés es ante todo una respuesta de adaptación: adrenalina y cortisol enfocan la atención y movilizan energía.",
      "## El verdadero peligro: la duración sin descanso",
      "Lo perjudicial no es el pico puntual de tensión, sino el estrés crónico mantenido sin pausas, que desgasta el sueño y las defensas.",
      "## Cómo percibirlo y recuperarse",
      "Entender las señales físicas como preparación y cuidar el descanso — sueño, ejercicio, pausas reales y apoyo social — marca la diferencia.",
      "**Sources :**\n[1] Yerkes, R. M., & Dodson, J. D. (1908).\n[2] McEwen, B. S. (1998).\n[3] Jamieson, J. P., et al. (2010)."
    ]
  },
  {
    id: "devoirs-utiles-ou-pas-recherches",
    urlStatique: "devoirs-utiles-ou-pas.html",
    categorie: "Éducation",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-25T12:00:00Z",
    dateModif: "2026-11-25T12:00:00Z",
    image: "/images/devoirs-ecole.webp",
    imageWidth: 1280,
    imageHeight: 961,
    imageAlt: "Sac d'école, cahier ouvert et stylo posés sur une table pour les devoirs (CC0 / Aaron Burden)",
    articlesSimilairesIds: ["dormir-pour-apprendre-sommeil-memoire", "pourquoi-difficile-changer-habitude"],
    motsCles: "devoirs scolaires, éducation, pédagogie, réussite scolaire, primaire, collège, lycée, autonomie élève, Educa-Psy",
    titre: "Les devoirs : utiles ou pas ? Ce que montrent les recherches",
    resume: "C'est le débat qui revient chaque année à la maison comme à l'école. La recherche, elle, donne une réponse nuancée : tout dépend de l'âge.",
    contenu: [
      "## Au primaire : peu d'effet sur les notes, un vrai coût si la charge déborde",
      "Au primaire, les études convergent : l'effet des devoirs sur les résultats scolaires est faible, parfois nul. Ce qui compte le plus à cet âge, c'est la lecture — même libre, même pour le plaisir — et le sommeil. Des devoirs longs et répétitifs peuvent même produire l'effet inverse : fatigue, conflits familiaux et dégoût précoce de l'école.",
      "## Au collège et au lycée : la qualité bat la quantité",
      "Au collège et au lycée, le tableau change. Les devoirs ont un effet positif mesurable, à condition qu'ils soient courts, ciblés et corrigés. Un exercice qui prolonge la leçon du jour consolide la mémoire ; dix exercices identiques n'ajoutent rien. La qualité bat la quantité, et le retour de l'enseignant — savoir ce qu'on a réussi et ce qu'on a manqué — est plus important que le devoir lui-même.",
      "## Trois repères simples pour les parents",
      "Pour les parents, trois repères simples. **Un cadre régulier** vaut mieux qu'une surveillance constante : un créneau calme, toujours à peu près à la même heure et loin des écrans, installe une routine sans bataille quotidienne. **Encourager l'autonomie** vaut mieux que faire à la place de l'enfant : aider à comprendre la consigne, puis laisser chercher, même s'il reste une erreur. Enfin, **protéger le temps de jeu et de sommeil** : un élève reposé apprend le lendemain en classe bien plus vite qu'un enfant épuisé le soir sur son cahier.",
      "**Sources :**\n[1] Cooper, H., Robinson, J. C., & Patall, E. A. (2006). « Does homework improve academic achievement? A synthesis of research, 1987–2003 », *Review of Educational Research*, 76(1), 1-62.\n[2] Hattie, J. (2009). *Visible Learning*, Routledge."
    ],
    titre_en: "Homework: Helpful or Pointless? What Research Actually Shows",
    resume_en: "Every school year brings the same debate home. Educational research points to a nuanced answer: it largely depends on age and feedback quality.",
    contenu_en: [
      "## In elementary school: minimal grade gains, real fatigue risk",
      "In early grades, studies consistently find little to no direct effect of homework on test scores. Reading for pleasure and getting enough sleep matter far more. Long, repetitive worksheets often spark family conflict and early school burnout.",
      "## In middle and high school: quality beats volume",
      "For older students, homework shows measurable benefits when it is brief, focused, and reviewed with clear teacher feedback. One thoughtful problem deepens memory; ten identical drills add little.",
      "## Three practical guideposts for parents",
      "**Keep a steady routine** in a quiet, screen-free spot rather than hovering constantly. **Support autonomy** by clarifying instructions without doing the work for them. And **protect sleep and play** so students arrive in class rested and ready to learn.",
      "**Sources :**\n[1] Cooper, H., Robinson, J. C., & Patall, E. A. (2006). *Review of Educational Research*, 76(1), 1-62.\n[2] Hattie, J. (2009). *Visible Learning*, Routledge."
    ],
    titre_ht: "Devwa lekòl : èske yo itil toutbon ? Sa rechèch yo montre",
    resume_ht: "Chak ane se menm deba a lakay ak lekòl. Rechèch nan edikasyon bay yon repons klè : tout bagay depann de laj elèv la ak kalite egzèsis la.",
    contenu_ht: [
      "## Nan klas primè : efè a fèb sou nòt yo",
      "Pou timoun piti yo, lekti lib ak bon dòmi pi enpòtan anpil pase pil devwa ki long ak repetitif ki fatige timoun nan.",
      "## Nan segondè : kalite pi enpòtan pase kantite",
      "Pou pi gran yo, devwa ki kout, presi epi pwofesè a korije toutbon ede memwa a kenbe leson jounen an.",
      "## Twa konsèy senp pou paran yo",
      "**Mete yon lè regilye** lwen ekran, **ankouraje otonomi** san fè devwa a nan plas timoun nan, epi **pwoteje tan jwèt ak dòmi**.",
      "**Sources :**\n[1] Cooper, H., Robinson, J. C., & Patall, E. A. (2006).\n[2] Hattie, J. (2009). *Visible Learning*, Routledge."
    ],
    titre_es: "¿Sirven las tareas escolares? Lo que muestran las investigaciones",
    resume_es: "El debate vuelve cada curso escolar. La investigación educativa ofrece una respuesta matizada: depende de la edad y de la calidad de la corrección.",
    contenu_es: [
      "## En primaria: poco efecto académico y riesgo de fatiga",
      "En los primeros años, la lectura por placer y el descanso pesan mucho más que las tareas largas y repetitivas.",
      "## En secundaria: la calidad supera a la cantidad",
      "En etapas superiores, las tareas breves, bien enfocadas y corregidas con retroalimentación docente sí consolidan lo aprendido.",
      "## Tres pautas sencillas para las familias",
      "**Mantener una rutina tranquila**, **fomentar la autonomía** sin sustituir al estudiante y **proteger las horas de juego y sueño**.",
      "**Sources :**\n[1] Cooper, H., Robinson, J. C., & Patall, E. A. (2006).\n[2] Hattie, J. (2009). *Visible Learning*, Routledge."
    ]
  },
  {
    id: "dormir-pour-apprendre-sommeil-memoire",
    urlStatique: "dormir-pour-apprendre.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-25T10:00:00Z",
    dateModif: "2026-11-25T10:00:00Z",
    image: "/images/sommeil-memoire.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Chat paisiblement endormi sur des draps rayés, illustrant le repos et la récupération nocturne (CC0 / Alexander Possingham)",
    articlesSimilairesIds: ["devoirs-utiles-ou-pas-recherches", "stress-pas-toujours-ennemi"],
    motsCles: "sommeil, mémoire, apprentissage, consolidation mnésique, sommeil profond, sommeil paradoxal, psychologie, Educa-Psy",
    titre: "Dormir pour apprendre : le rôle du sommeil dans la mémoire",
    resume: "Sacrifier quelques heures de sommeil pour réviser semble rentable sur le moment. Les neurosciences montrent pourtant l'inverse : la mémoire se consolide surtout la nuit.",
    contenu: [
      "On croit souvent que le sommeil met le cerveau « en pause ». En réalité, une fois les paupières fermées, l'activité cérébrale reste intense : elle change simplement de tâche. Au lieu d'absorber de nouvelles informations, le cerveau rejoue, trie et range ce qui a été vécu dans la journée.",
      "## Deux phases complémentaires pour fixer les souvenirs",
      "Pendant le **sommeil lent profond**, qui domine en début de nuit, les souvenirs récents stockés provisoirement dans l'hippocampe sont transférés vers le néocortex, notre mémoire à long terme. Les connexions inutiles sont élaguées pour libérer de la place. Plus tard, lors du **sommeil paradoxal**, le cerveau tisse des liens entre les connaissances anciennes et nouvelles — ce qui consolide les gestes, les langues et la compréhension globale.",
      "## Pourquoi une nuit blanche saborde les révisions",
      "Les expériences montrent qu'après une privation de sommeil, la capacité à retenir de nouvelles notions chute nettement le lendemain : sans nuit complète, l'hippocampe sature avant même d'enregistrer. À l'inverse, dormir après avoir étudié réduit l'oubli et rend l'information plus facile à retrouver sous pression, par exemple lors d'un examen.",
      "## Trois habitudes simples pour aider sa mémoire la nuit",
      "Pour tirer parti de ce mécanisme naturel, la régularité prime. Se coucher et se lever à des heures proches aide l'horloge biologique à installer un sommeil profond de qualité. Réviser une notion difficile en fin d'après-midi ou en soirée — sans écran lumineux dans la dernière demi-heure — facilite son tri nocturne. Quant aux enfants et adolescents, protéger leurs heures de sommeil reste l'un des soutiens scolaires les plus efficaces et les plus sous-estimés.",
      "**Sources :**\n[1] Diekelmann, S., & Born, J. (2010). « The memory function of sleep », *Nature Reviews Neuroscience*, 11(2), 114-126.\n[2] Rasch, B., & Born, J. (2013). « About sleep's role in memory », *Physiological Reviews*, 93(2), 681-766."
    ],
    titre_en: "Sleeping to Learn: How Sleep Builds Long-Term Memory",
    resume_en: "Cutting sleep short to cram seems productive in the moment. Neuroscience reveals the opposite: the brain consolidates most memories overnight.",
    contenu_en: [
      "Far from shutting down, a sleeping brain stays remarkably active — it simply switches from intake mode to filing mode, replaying and sorting what we learned during the day.",
      "## Two complementary stages of memory consolidation",
      "During **deep slow-wave sleep**, fresh traces move from the hippocampus to long-term storage in the cortex. Later, during **REM sleep**, the brain links new lessons with prior knowledge.",
      "## Why pulling an all-nighter backfires",
      "Without sleep, the brain's short-term inbox fills up quickly and recall drops the next day. Regular bedtimes, screen-free evenings, and protected sleep hours are some of the strongest allies for learners of every age.",
      "**Sources :**\n[1] Diekelmann, S., & Born, J. (2010). *Nature Reviews Neuroscience*, 11(2), 114-126.\n[2] Rasch, B., & Born, J. (2013). *Physiological Reviews*, 93(2), 681-766."
    ],
    titre_ht: "Dòmi pou aprann : wòl dòmi jwe nan memwa nou",
    resume_ht: "Retire kèk èdtan dòmi pou etidye sanble yon bon lide, men nerosyans montre se lannuit sèvo a klase ak fikse tout sa nou aprann.",
    contenu_ht: [
      "Lè nou dòmi, sèvo a pa kanpe travay : li triye epi li ranje enfòmasyon jounen an nan memwa alontèm.",
      "## Poukisa pase nuit blan fè plis mal pase byen",
      "San bon dòmi, konsantrasyon desann vit epi leson yo bliye pi fasil. Kenbe yon lè dòmi regilye san ekran anvan kouche ede elèv yo sonje pi byen.",
      "**Sources :**\n[1] Diekelmann, S., & Born, J. (2010).\n[2] Rasch, B., & Born, J. (2013)."
    ],
    titre_es: "Dormir para aprender: el papel del sueño en la memoria",
    resume_es: "Recortar horas de sueño para repasar parece rentable, pero la neurociencia demuestra que el cerebro consolida los recuerdos principalmente mientras dormimos.",
    contenu_es: [
      "Lejos de apagarse, el cerebro dormido reorganiza lo aprendido: el sueño profundo fija datos recientes y el sueño REM conecta ideas entre sí.",
      "## Por qué trasnochar perjudica el estudio",
      "La falta de sueño satura la memoria a corto plazo. Mantener horarios regulares y alejar pantallas antes de dormir mejora el aprendizaje.",
      "**Sources :**\n[1] Diekelmann, S., & Born, J. (2010).\n[2] Rasch, B., & Born, J. (2013)."
    ]
  },
  {
    id: "baillement-contagieux-insolite",
    urlStatique: "baillement-contagieux.html",
    categorie: "Psychologie",
    aLaUne: false,
    auteur: "Stanley Mazile",
    date: "2026-11-25T08:00:00Z",
    dateModif: "2026-11-25T08:00:00Z",
    image: "/images/baillement-contagieux.webp",
    imageWidth: 1280,
    imageHeight: 853,
    imageAlt: "Nourrisson en train de bâiller largement sur une couverture jaune (CC BY-SA 4.0 / Martin Falbisoner)",
    articlesSimilairesIds: ["biais-psychologiques-cerveau", "dormir-pour-apprendre-sommeil-memoire"],
    motsCles: "bâillement contagieux, neurones miroirs, empathie, insolite, psychologie sociale, vigilance cérébrale, Educa-Psy",
    titre: "Pourquoi bâillons-nous quand les autres bâillent ?",
    resume: "Il suffit parfois de voir un inconnu bâiller — ou simplement de lire ces quelques lignes — pour sentir sa propre mâchoire s'ouvrir. Ce réflexe banal cache un fascinant mécanisme social.",
    contenu: [
      "Contrairement à une idée tenace, nous ne bâillons pas d'abord pour « manquer d'oxygène ». Les expériences ont montré que modifier le taux d'oxygène dans l'air ne change presque rien au phénomène. Pour les chercheurs, le bâillement sert plutôt à stimuler la vigilance et à refroidir légèrement le cerveau lorsque l'attention baisse ou lors des transitions entre veille et sommeil.",
      "## Un réflexe de résonance entre cerveaux",
      "Reste le mystère de la « contagion ». Chez l'humain, près d'une personne sur deux répond par un bâillement dans les minutes qui suivent celui d'un autre. Ce réflexe apparaît progressivement chez l'enfant après quatre ans, à l'âge où se développent les capacités à se représenter ce que ressent autrui. En observant quelqu'un bâiller, nos réseaux moteurs s'activent automatiquement par imitation — et il suffit parfois d'y penser pour déclencher la réponse.",
      "## Plus fréquent entre proches, et partagé avec certains animaux",
      "Plusieurs études d'éthologie montrent que la contagion du bâillement est encore plus rapide et fréquente entre membres d'une même famille ou amis proches qu'entre inconnus. Elle ne nous est même pas réservée : les chimpanzés, les bonobos et même les chiens domestiques peuvent « attraper » le bâillement de leur humain. À l'échelle d'un groupe, se synchroniser ainsi aurait aidé nos ancêtres à ajuster ensemble leur niveau d'éveil.",
      "Bâiller en même temps qu'un proche n'est donc ni de l'impolitesse ni un hasard : c'est un minuscule rappel de la façon dont notre cerveau reste accordé à ceux qui nous entourent.",
      "**Sources :**\n[1] Palagi, E., Leone, A., Mancini, G., & Ferrari, P. F. (2009). « Contagious yawning in gelada baboons as a possible expression of empathy », *Proceedings of the Royal Society B*, 276, 3331-3336 ; Norscia, I., & Palagi, E. (2011). « Yawn Contagion and Empathy in Homo sapiens », *PLoS ONE*, 6(12), e28472.\n[2] Gallup, A. C., & Gallup, G. G. Jr. (2007). « Yawning as a brain cooling mechanism », *Evolutionary Psychology*, 5(1), 92-101.\n[3] Millen, A., & Anderson, J. R. (2016) ; Helt, M. S., et al. (2010), *Child Development* (développement du bâillement contagieux chez l'enfant vers 4-5 ans)."
    ],
    titre_en: "Why Do We Yawn When Other People Yawn?",
    resume_en: "Simply seeing someone yawn — or reading the word itself — can trigger your own jaw to open. This everyday reflex opens a window onto social resonance.",
    contenu_en: [
      "Contrary to popular myth, yawning is not primarily caused by a lack of oxygen. Researchers link it instead to regulating alertness and slightly cooling the brain during transitions in attention.",
      "## A brain-to-brain resonance reflex",
      "Roughly half of adults yawn within minutes of seeing someone else do so — a contagious response that emerges in childhood around age four alongside social perspective-taking.",
      "## Stronger with loved ones, and shared across species",
      "Contagious yawning happens more quickly between family members and close friends than strangers, and is even observed in chimpanzees and family dogs, helping groups stay attuned to one another.",
      "**Sources :**\n[1] Palagi, E., Leone, A., Mancini, G., & Ferrari, P. F. (2009). *Proceedings of the Royal Society B*, 276 ; Norscia, I., & Palagi, E. (2011). *PLoS ONE*, 6(12).\n[2] Gallup, A. C., & Gallup, G. G. Jr. (2007). *Evolutionary Psychology*, 5(1), 92-101.\n[3] Millen, A., & Anderson, J. R. (2016) ; Helt, M. S., et al. (2010), *Child Development* (contagious yawning emerging around ages 4-5)."
    ],
    titre_ht: "Poukisa nou baye lè lòt moun ap baye ?",
    resume_ht: "Sèlman wè yon moun ap baye — oswa li mo sa a — souvan fè nou baye tou. Ti reflèks sa a montre kijan sèvo nou konekte ak lòt moun.",
    contenu_ht: [
      "Kontrèman ak sa moun konn panse, baye ede sèvo a refwadi yon ti kras epi kenbe vijilans lè atansyon ap desann.",
      "## Yon reflèks ki kontajye pi vit ant moun ki pwòch",
      "Etid montre nou baye pi fasil lè se yon zanmi oswa yon manm fanmi ki baye devan nou, yon siy ki lye ak anpati ak lavi an gwoup.",
      "**Sources :**\n[1] Palagi, E. et al. (2009) ; Norscia, I., & Palagi, E. (2011).\n[2] Gallup, A. C., & Gallup, G. G. Jr. (2007).\n[3] Millen, A., & Anderson, J. R. (2016) ; Helt, M. S., et al. (2010), *Child Development*."
    ],
    titre_es: "¿Por qué bostezamos cuando otros bostezan?",
    resume_es: "Basta ver bostezar a alguien — o leer estas líneas — para sentir el impulso de imitarlo. Este reflejo cotidiano revela cómo se sincroniza nuestro cerebro social.",
    contenu_es: [
      "Lejos de deberse a falta de oxígeno, el bostezo ayuda a regular la temperatura cerebral y la atención, y su contagio refleja circuitos de resonancia motora y empatía.",
      "## Más frecuente entre personas cercanas",
      "Diversos estudios muestran que el bostezo se contagia más rápido entre familiares y amigos, e incluso en chimpancés y perros.",
      "**Sources :**\n[1] Palagi, E. et al. (2009) ; Norscia, I., & Palagi, E. (2011).\n[2] Gallup, A. C., & Gallup, G. G. Jr. (2007).\n[3] Millen, A., & Anderson, J. R. (2016) ; Helt, M. S., et al. (2010), *Child Development*."
    ]
  }
];

const IMAGE_EDUCATION_PROVINCE_SVG = "images/education-province.svg";
const ALT_EDUCATION_PROVINCE_FR = "Illustration de l'accès à l'éducation de qualité dans nos villes de province : élèves, salle de classe et livres ouverts";

function estUrlImgbb(url) {
  return typeof url === "string" && /https?:\/\/(?:i\.)?(?:ibb\.co|imgbb\.com)\//i.test(url);
}

function convertirLienLocalEnWebp(url) {
  if (typeof url !== "string") return url;
  return url.replace(
    /(^|\/)(images\/(?:education[124]|gta6-lancement|gta6-manette-ps5|gta6-vice-city-miami))\.(?:png|jpe?g)(?=$|[?#])/gi,
    "$1$2.webp"
  );
}

function remplacerUrlImgbb(url, article) {
  if (!estUrlImgbb(url)) return convertirLienLocalEnWebp(url);
  if (/odd/i.test(url)) return IMAGE_EDUCATION_PROVINCE_SVG;
  if (/education4/i.test(url)) return "images/education4.webp";
  const slug = slugifyCategorie((article && article.categorie) || "");
  return slug === "education" ? IMAGE_EDUCATION_PROVINCE_SVG : "images/image2.webp";
}

function nettoyerImgbbDansTexte(texte, article) {
  if (typeof texte !== "string") return texte;
  return texte
    .replace(/!\[([^\]]*)\]\((https?:\/\/(?:i\.)?(?:ibb\.co|imgbb\.com)\/[^\s)]+)\)/gi, (_, altBrut, urlBrut) => {
      const altPropre = (altBrut || "").trim();
      const estArticleProvince = /province/i.test((article && article.titre) || "") || /odd/i.test(urlBrut);
      const altFinal = (estArticleProvince && (!altPropre || /^éducation de qualité$/i.test(altPropre)))
        ? ALT_EDUCATION_PROVINCE_FR
        : (altPropre || ALT_EDUCATION_PROVINCE_FR);
      return `![${altFinal}](${remplacerUrlImgbb(urlBrut, article)})`;
    })
    .replace(/https?:\/\/(?:i\.)?(?:ibb\.co|imgbb\.com)\/[^\s)"']+/gi, (urlBrut) => remplacerUrlImgbb(urlBrut, article))
    .replace(/(\/?images\/(?:education[124]|gta6-lancement|gta6-manette-ps5|gta6-vice-city-miami))\.(?:png|jpe?g)/gi, "$1.webp");
}

function normaliserArticle(article) {
  if (!article) return article;
  const articleNorm = {
    ...article,
    categorie: normaliserCategorieArticle(article.categorie)
  };
  if (typeof articleNorm.image === "string") {
    articleNorm.image = estUrlImgbb(articleNorm.image)
      ? remplacerUrlImgbb(articleNorm.image, articleNorm)
      : convertirLienLocalEnWebp(articleNorm.image);
  }
  for (const champContenu of ["contenu", "contenu_en", "contenu_ht", "contenu_es"]) {
    const val = articleNorm[champContenu];
    if (Array.isArray(val)) {
      articleNorm[champContenu] = val.map(bloc => nettoyerImgbbDansTexte(bloc, articleNorm));
    } else if (typeof val === "string") {
      articleNorm[champContenu] = nettoyerImgbbDansTexte(val, articleNorm);
    }
  }
  return articleNorm;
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
  const titre = ((article && article.titre) || "").toLowerCase();
  if (titre.includes("fanm") || titre.includes("genre") || titre.includes("violence") || titre.includes("femme") || titre.includes("grand-goave")) {
    return "images/Fanm.webp";
  }
  if (titre.includes("gpt") || titre.includes("astra") || titre.includes("ia") || titre.includes("intelligence artificielle") || titre.includes("affective") || titre.includes("dependance")) {
    return "images/image2.webp";
  }
  if (titre.includes("kenscoff") || titre.includes("crise") || titre.includes("massacre") || titre.includes("etat")) {
    return "images/Droit.webp";
  }
  if (titre.includes("rentree") || titre.includes("scolaire") || titre.includes("ecole")) {
    return "images/Ecole.webp";
  }

  // Fallback par catégorie
  const slug = slugifyCategorie((article && article.categorie) || "");
  if (slug === "education") return "images/Ecole.webp";
  if (slug === "psychologie") return "images/image2.webp";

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
       <img src="${img.url}" alt="${img.alt}" loading="lazy" onerror="this.onerror=null;this.src='images/logo.webp'">
       ${!estSvg && img.alt ? `<figcaption class="carousel-caption">${img.alt}</figcaption>` : ""}
     </div>`;
  }).join("");
  const dots = images.length > 1 ? images.map((_, i) =>
    `<button type="button" class="carousel-dot ${i === 0 ? "active" : ""}"
       data-index="${i}" aria-label="Image ${i + 1}"></button>`).join("") : "";
  const navs = images.length > 1 ? `
      <button type="button" class="carousel-nav prev" aria-label="Image précédente">‹</button>
      <button type="button" class="carousel-nav next" aria-label="Image suivante">›</button>` : "";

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
      blocs.push(`<figure class="${figCls}"><img src="${url}" alt="${alt}" loading="lazy" class="${imgCls}" onerror="this.onerror=null;this.src='images/logo.webp'">${legende}</figure>`);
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
  let boutons = `<button type="button" class="pagination-btn" data-page="prev" ${pageActuelle === 1 ? "disabled" : ""} aria-label="Page précédente">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    boutons += `<button type="button" class="pagination-btn ${i === pageActuelle ? "active" : ""}" data-page="${i}">${i}</button>`;
  }
  boutons += `<button type="button" class="pagination-btn" data-page="next" ${pageActuelle === totalPages ? "disabled" : ""} aria-label="Page suivante">›</button>`;
  return `<nav class="pagination" aria-label="Pagination des articles">${boutons}</nav>`;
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
  const labelAccueil = window.EducaPsyI18n ? window.EducaPsyI18n.texte("nav_accueil") : "Accueil";
  const labelArticles = window.EducaPsyI18n ? window.EducaPsyI18n.texte("nav_articles") : "Articles";
  const labelFilAriane = window.EducaPsyI18n ? window.EducaPsyI18n.texte("breadcrumb_label") : "Fil d'Ariane";
  const titreTexte = titre || article.titre || "";
  const categorie = (article.categorie || "").trim();
  const siteUrl = "https://educa-psy.web.app";
  const urlActuelle = typeof window !== "undefined" ? window.location.href : `${siteUrl}/article.html?id=${article.id}`;

  const chevronSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;

  let position = 1;
  let itemsHtml = `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="index.html" itemprop="item">
        <span itemprop="name" data-i18n="nav_accueil">${labelAccueil}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="articles.html" itemprop="item">
        <span itemprop="name" data-i18n="nav_articles">${labelArticles}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>`;

  if (categorie) {
    itemsHtml += `
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="articles.html?cat=${encodeURIComponent(categorie)}" itemprop="item">
        <span itemprop="name">${categorie}</span>
      </a>
      <meta itemprop="position" content="${position++}">
    </li>`;
  }

  const titreEchappeAttr = titreTexte.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const titreEchappeContenu = titreTexte.replace(/</g, "&lt;").replace(/>/g, "&gt;");

  itemsHtml += `
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name" title="${titreEchappeAttr}">${titreEchappeContenu}</span>
      <link itemprop="item" href="${urlActuelle}">
      <meta itemprop="position" content="${position}">
    </li>`;

  return `
    <nav class="breadcrumb-nav" aria-label="${labelFilAriane}">
      <ol class="breadcrumb-list" itemscope itemtype="https://schema.org/BreadcrumbList">
        ${itemsHtml}
      </ol>
    </nav>`;
}

function mettreAJourFilArianeArticles(catActuelle) {
  const container = document.getElementById("breadcrumb-articles-container");
  if (!container) return;

  const labelAccueil = window.EducaPsyI18n ? window.EducaPsyI18n.texte("nav_accueil") : "Accueil";
  const labelArticles = window.EducaPsyI18n ? window.EducaPsyI18n.texte("nav_articles") : "Articles";
  const labelFilAriane = window.EducaPsyI18n ? window.EducaPsyI18n.texte("breadcrumb_label") : "Fil d'Ariane";
  const siteUrl = "https://educa-psy.web.app";
  const chevronSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"></polyline></svg>`;

  let itemsHtml = `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="index.html" itemprop="item">
        <span itemprop="name" data-i18n="nav_accueil">${labelAccueil}</span>
      </a>
      <meta itemprop="position" content="1">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>`;

  const estFiltreCat = catActuelle && catActuelle !== "Tous";

  if (!estFiltreCat) {
    itemsHtml += `
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name" data-i18n="nav_articles">${labelArticles}</span>
      <link itemprop="item" href="${siteUrl}/articles.html">
      <meta itemprop="position" content="2">
    </li>`;
  } else {
    itemsHtml += `
    <li class="breadcrumb-item" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem">
      <a class="breadcrumb-link" href="articles.html" itemprop="item">
        <span itemprop="name" data-i18n="nav_articles">${labelArticles}</span>
      </a>
      <meta itemprop="position" content="2">
    </li>
    <li class="breadcrumb-separator" aria-hidden="true">${chevronSvg}</li>
    <li class="breadcrumb-item current" itemprop="itemListElement" itemscope itemtype="https://schema.org/ListItem" aria-current="page">
      <span class="breadcrumb-current" itemprop="name">${catActuelle}</span>
      <link itemprop="item" href="${siteUrl}/articles.html?cat=${encodeURIComponent(catActuelle)}">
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
    { "@type": "ListItem", "position": 1, "name": "Accueil", "item": `${siteUrl}/` },
    { "@type": "ListItem", "position": 2, "name": "Articles", "item": `${siteUrl}/articles.html` }
  ];
  if (estFiltreCat) {
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 3,
      "name": catActuelle,
      "item": `${siteUrl}/articles.html?cat=${encodeURIComponent(catActuelle)}`
    });
  }

  script.textContent = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    "itemListElement": breadcrumbElements
  });
  document.head.appendChild(script);
}

/* ---------- Gabarits HTML ---------- */

function carteArticleHTML(article, featured = false) {
  const langue = localStorage.getItem("educapsy-langue") || "fr";
  const slug = slugifyCategorie(article.categorie || "");
  const titre = champLocale(article, "titre", langue);
  const resume = champLocale(article, "resume", langue);
  const hrefArticle = urlArticleCanonique(article);
  const imageUrl = obtenirImageArticle(article);
  const estImageSvg = /\.svg(?:[?#].*)?$/i.test(imageUrl || "");
  const image = imageUrl ? `
    <a href="${hrefArticle}" class="article-card-media${estImageSvg ? " article-card-media--svg" : ""}" aria-label="${titre || ''}">
      <img class="article-card-image" src="${imageUrl}" alt="${titre || ''}" loading="lazy" decoding="async" width="1280" height="720" onerror="this.onerror=null;this.src='images/logo.webp'">
    </a>` : "";
  return `
    <article class="article-card ${featured ? "article-card--featured" : ""} cat-${slug}">
      ${image}
      <span class="tag tag-${slug}">${article.categorie || ""}</span>
      <h2 class="article-card-title"><a href="${hrefArticle}">${titre || "(sans titre)"}</a></h2>
      <p class="article-card-resume">${resume || ""}</p>
      <div class="article-card-meta">${miniatureAuteurCarteHTML(article.auteur)}<span>${article.auteur || "Équipe Educa-Psy"} · ${formaterDateFirestore(article.date)}</span></div>
      <a class="read-more" href="${hrefArticle}">Lire l'article →</a>
    </article>`;
}

function articleIntrouvableHTML() {
  return `
    <div class="article-not-found">
      <h1>Article introuvable</h1>
      <p>L'article que vous cherchez n'existe pas ou a été déplacé.</p>
      <a class="btn btn-primary" href="index.html">← Retour à l'accueil</a>
    </div>`;
}

function erreurChargementHTML() {
  return `<p class="empty-msg">Impossible de charger les articles pour le moment. Vérifiez la configuration de votre base de données.</p>`;
}

/* ---------- Page d'accueil (aperçu minimal) ---------- */

async function initAccueilFirebase() {
  const zoneRecents = document.getElementById("articles-recents");
  if (!zoneRecents) return; // pas sur la page d'accueil

  const zoneFeatured = document.getElementById("featured-article");
  if (zoneFeatured && !zoneFeatured.children.length) {
    zoneFeatured.innerHTML = squeletteCarteHTML();
  }
  zoneRecents.innerHTML = squelettesGrilleHTML(NB_RECENTS_ACCUEIL);

  let tous;
  try {
    tous = await chargerArticles();
  } catch (err) {
    console.error("Erreur Firestore (chargerArticles) :", err);
    zoneRecents.innerHTML = erreurChargementHTML();
    return;
  }

  if (!tous.length) {
    if (zoneFeatured) zoneFeatured.innerHTML = "";
    zoneRecents.innerHTML = `<p class="empty-msg">Aucun article publié pour le moment.</p>`;
    return;
  }

  const premier = tous.find(a => a.aLaUne === true) || tous[0];
  const recents = tous.filter(a => a.id !== premier.id).slice(0, NB_RECENTS_ACCUEIL);

  if (zoneFeatured) zoneFeatured.innerHTML = carteArticleHTML(premier, true);
  zoneRecents.innerHTML = recents.map(a => carteArticleHTML(a)).join("")
    || `<p class="empty-msg">Aucun autre article pour le moment.</p>`;
}

/* ---------- Page articles.html (liste complète, pagination instantanée) ---------- */

async function initArticlesListePage() {
  const grille = document.getElementById("articles-grid");
  if (!grille) return; // pas sur la page articles.html

  grille.innerHTML = squelettesGrilleHTML(TAILLE_PAGE_ARTICLES);

  let tous;
  try {
    tous = await chargerArticles();
  } catch (err) {
    console.error("Erreur Firestore (chargerArticles) :", err);
    grille.innerHTML = erreurChargementHTML();
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const catBrut = params.get("cat");
  let catActuelle = !catBrut || retirerAccents(catBrut.toLowerCase()).trim() === "tous"
    ? "Tous"
    : normaliserCategorieArticle(catBrut);
  let rechercheActuelle = "";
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

  function afficher() {
    mettreAJourFilArianeArticles(catActuelle);
    let filtres = correspondCategorie("Tous", catActuelle) || catActuelle === "Tous"
      ? tous
      : tous.filter(a => correspondCategorie(a.categorie, catActuelle));

    if (rechercheActuelle) {
      const q = retirerAccents(rechercheActuelle.toLowerCase());
      filtres = filtres.filter(a =>
        retirerAccents((a.titre || "").toLowerCase()).includes(q) ||
        retirerAccents((a.resume || "").toLowerCase()).includes(q));
    }

    const totalPages = Math.max(1, Math.ceil(filtres.length / TAILLE_PAGE_ARTICLES));
    if (pageActuelle > totalPages) pageActuelle = totalPages;

    const debut = (pageActuelle - 1) * TAILLE_PAGE_ARTICLES;
    const visibles = filtres.slice(debut, debut + TAILLE_PAGE_ARTICLES);

    grille.innerHTML = visibles.map(a => carteArticleHTML(a)).join("")
      || `<p class="empty-msg">Aucun article ne correspond pour l'instant — essayez une autre recherche ou une autre rubrique.</p>`;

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
  }

  const onglets = document.querySelectorAll(".filter-tab[data-cat]");
  onglets.forEach(onglet => {
    onglet.classList.toggle("active", correspondCategorie(onglet.dataset.cat, catActuelle));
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

  const champRecherche = document.getElementById("recherche-articles");
  if (champRecherche) {
    if (rechercheActuelle) {
      champRecherche.value = rechercheActuelle;
    }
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
  const urlParams = new URLSearchParams(window.location.search);
  const id = urlParams.get("id") || article.id || "";
  const urlArticle = article.urlStatique
    ? `${siteUrl}/${article.urlStatique}`
    : (id ? `${siteUrl}/article.html?id=${encodeURIComponent(id)}` : `${siteUrl}/article.html`);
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
  const urlArticle = article.urlStatique
    ? `${siteUrl}/${article.urlStatique}`
    : window.location.href;
  const categorie = (article.categorie || "").trim();
  const imageSeo = resoudreImageRasterSeo(article);
  const langue = localStorage.getItem("educapsy-langue") || "fr";
  const motsTotal = Array.isArray(contenu)
    ? contenu.filter(b => typeof b === "string").join(" ").split(/\s+/).filter(Boolean).length
    : 0;

  const breadcrumbElements = [
    {
      "@type": "ListItem",
      "position": 1,
      "name": "Accueil",
      "item": `${siteUrl}/`
    },
    {
      "@type": "ListItem",
      "position": 2,
      "name": "Articles",
      "item": `${siteUrl}/articles.html`
    }
  ];

  if (categorie) {
    breadcrumbElements.push({
      "@type": "ListItem",
      "position": 3,
      "name": categorie,
      "item": `${siteUrl}/articles.html?cat=${encodeURIComponent(categorie)}`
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
      "name": article.auteur || "Équipe Educa-Psy",
      "url": `${siteUrl}/a-propos.html`,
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

async function initArticlePageFirebase() {
  const zone = document.getElementById("article-content");
  if (!zone) return;

  const params = new URLSearchParams(window.location.search);
  const id = params.get("id") || zone.dataset.articleId || "";

  if (!id) {
    zone.innerHTML = articleIntrouvableHTML();
    document.title = "Article introuvable — Educa-Psy";
    return;
  }

  const estPreRenduFr = zone.dataset.prerendered === "1" && Boolean(zone.querySelector(".article-title"));

  if (!estPreRenduFr && !zone.querySelector(".article-title")) {
    zone.innerHTML = squeletteArticlePageHTML();
  }

  let article;
  try {
    article = await chargerArticleParId(id);
  } catch (err) {
    console.error("Erreur Firestore (chargerArticleParId) :", err);
    if (!estPreRenduFr) zone.innerHTML = erreurChargementHTML();
    return;
  }

  if (!article) {
    if (!estPreRenduFr) {
      zone.innerHTML = articleIntrouvableHTML();
      document.title = "Article introuvable — Educa-Psy";
    }
    return;
  }

  const langue = localStorage.getItem("educapsy-langue") || "fr";
  const t = (cle, defaut) => (window.EducaPsyI18n ? window.EducaPsyI18n.texte(cle) : defaut);
  const slug = slugifyCategorie(article.categorie || "");
  const titre = champLocale(article, "titre", langue);
  const resume = champLocale(article, "resume", langue);

  let contenu = [];
  const brut = article[`contenu_${langue}`] || article.contenu;
  if (Array.isArray(brut)) {
    contenu = brut;
  } else if (typeof brut === "string" && brut.trim()) {
    contenu = brut.split(/\n\s*\n/).map(s => s.trim()).filter(Boolean);
  }

  const garderStatique = estPreRenduFr && langue === "fr" && !zone.dataset.dynamique;

  if (!garderStatique) {
    zone.dataset.dynamique = "1";
    document.title = `${titre || article.titre} — Educa-Psy`;
    mettreAJourMetaTags(article, titre, resume);

    const tempsLecture = calculerTempsLecture(contenu);

    const imageUrl = obtenirImageArticle(article);
    const estHeroSvg = /\.svg(?:[?#].*)?$/i.test(imageUrl || "");
    const imageHero = imageUrl
      ? `<figure class="article-hero${estHeroSvg ? " article-hero--svg" : ""}">
          <img class="article-image" src="${imageUrl}" alt="${article.imageAlt || titre || ""}" fetchpriority="high" onerror="this.onerror=null;this.src='images/logo.webp'">
         </figure>`
      : "";

    const dateObj = article.date && article.date.toDate ? article.date.toDate() : new Date(article.date);
    const dateIso = !isNaN(dateObj.getTime()) ? dateObj.toISOString() : "";
    const filArianeHtml = genererFilArianeArticleHTML(article, titre);
    const urlPage = window.location.href;
    const titreShare = titre || article.titre || "Educa-Psy";
    const urlEncodee = encodeURIComponent(urlPage);
    const texteEncode = encodeURIComponent(`${titreShare} — Educa-Psy`);

    const catLibelle = slug === "education"
      ? t("nav_education", "Éducation")
      : (slug === "psychologie" ? t("nav_psychologie", "Psychologie") : (article.categorie || "Psychologie"));

    const shareSectionHtml = `
      <div class="article-share-section">
        <span class="share-label">${t("partager_article", "Partager cet article :")}</span>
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
          <button type="button" class="share-action-btn share-copy" id="btn-partager" aria-label="${t("copier_lien", "Copier le lien")}">
            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
            <span id="label-copier">${t("copier_lien", "Copier le lien")}</span>
          </button>
        </div>
      </div>`;

    const contactHref = langue && langue !== "fr" ? `contact.html?lang=${encodeURIComponent(langue)}` : "contact.html";
    const ctaSectionHtml = `
      <aside class="cta-box article-cta-box" aria-labelledby="article-cta-titre">
        <h2 id="article-cta-titre">${t("cta_titre", "Besoin d'accompagnement ?")}</h2>
        <p>${t("cta_description", "Educa-Psy vous accompagne avec des services spécialisés adaptés à vos besoins :")}</p>
        <ul class="cta-services-list">
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${t("cta_service_psychologie", "Psychologie")}</li>
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${t("cta_service_education", "Éducation")}</li>
          <li class="cta-service-item"><span class="cta-service-dot" aria-hidden="true"></span>${t("cta_service_accompagnement", "Accompagnement")}</li>
        </ul>
        <a class="btn btn-primary" href="${contactHref}">${t("cta_bouton_contact", "Contacter Educa-Psy →")}</a>
      </aside>`;

    const nomAuteur = article.auteur || "Équipe Educa-Psy";

    const chapeauHtml = resume
      ? `<div class="article-chapeau"><p>${resume}</p></div>`
      : "";

    zone.innerHTML = `
      <article class="single-article">
        ${filArianeHtml}

        <header class="article-header">
          <div class="article-kicker-wrap">
            <a href="articles.html?cat=${encodeURIComponent(article.categorie || '')}" class="article-kicker cat-${slug}">
              <span class="kicker-dot"></span>
              ${article.categorie || "Actualité"}
            </a>
          </div>

          <h1 class="article-title">${titre || ""}</h1>

          ${chapeauHtml}

          <div class="article-meta-bar">
            <div class="article-author-badge">
              ${avatarAuteurHTML(nomAuteur)}
              <div class="author-details">
                <span class="author-name">${nomAuteur}</span>
                <span class="author-role">Educa-Psy · Publication</span>
              </div>
            </div>
            <div class="article-meta-info">
              <a href="articles.html?cat=${encodeURIComponent(article.categorie || '')}" class="tag tag-${slug} meta-category-badge">${catLibelle}</a>
              <span class="meta-separator" aria-hidden="true">·</span>
              <span class="article-date">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>
                <time datetime="${dateIso}">${formaterDateFirestore(article.date)}</time>
              </span>
              <span class="meta-separator" aria-hidden="true">·</span>
              <span class="article-readtime">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
                ${tempsLecture}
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
      if (similaires.length) {
        zoneSimilaires.innerHTML = `
          <h3>${t("articles_similaires", "Articles similaires")}</h3>
          <div class="articles-grid articles-grid--compact">
            ${similaires.map(a => carteArticleHTML(a)).join("")}
          </div>`;
      }
    } catch (err) {
      console.error("Erreur Firestore (articles similaires) :", err);
    }
  }

  if (!garderStatique) {
    injecterDonneesStructurees(article, titre, resume, contenu);
  }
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
}

window.addEventListener("educapsy-langue-changee", rechargerContenu);

document.addEventListener("DOMContentLoaded", () => {
  rechargerContenu();
});

