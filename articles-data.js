/* ============================================================
   EDUCA-PSY — articles-data.js
   ============================================================
   C'est ICI que vit le contenu du site. Pour publier un nouvel
   article, il suffit d'ajouter un nouveau bloc { ... } dans le
   tableau ci-dessous — aucune connaissance en HTML n'est requise.

   COMMENT AJOUTER UN ARTICLE :
   1. Copiez un bloc existant, du "{" au "}," qui le termine.
   2. Collez-le juste après la ligne "const articles = [".
   3. Remplissez les champs (voir description de chacun ci-dessous).
   4. Enregistrez le fichier. C'est tout — l'article apparaît
      automatiquement sur la page d'accueil et sa propre page.

   CHAMPS :
     id        → un numéro UNIQUE, jamais utilisé ailleurs dans ce
                 fichier (ex: 13, 14, 15...). Prenez le plus grand
                 id existant + 1.
     categorie → exactement l'un de : "Éducation", "Technologie",
                 "Science", "Psychologie"
     titre     → le titre de l'article
     auteur    → le nom de l'auteur (ex: "Équipe Educa-Psy")
     date      → au format "AAAA-MM-JJ", ex: "2026-08-10"
     resume    → une ou deux phrases, affichées sur la page d'accueil
     contenu   → le texte complet, sous forme de LISTE de paragraphes :
                 chaque paragraphe est un texte entre guillemets,
                 séparé du suivant par une virgule.
   ============================================================ */

const articles = [

  {
    id: 18,
    categorie: "Psychologie",
    titre: "Filles, garçons : ce n'est pas (que) l'apparence qui fait l'estime de soi des adolescents",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "On répète souvent que les adolescentes jugent leur valeur à leur apparence. Une étude menée auprès de 1 427 adolescents québécois, publiée en 2004 dans la revue Enfance, nuance fortement cette idée reçue : la compétence scolaire pèse au moins aussi lourd dans l'estime de soi des jeunes.",
    contenu: [
      "Comment les adolescents se perçoivent-ils — compétents ou non à l'école, en sport, dans leurs amitiés, dans leur apparence — et qu'est-ce qui nourrit le plus leur estime de soi globale ? Amélie Seidah, Thérèse Bouffard et Carole Vezeau ont posé la question à 840 filles et 587 garçons de première, troisième et cinquième secondaire (environ 12 à 17 ans), à l'aide du Profil des perceptions de soi à l'adolescence de Susan Harter, un questionnaire de référence en psychologie du développement.",
      "Trois résultats ressortent. D'abord, il existe bien des différences entre filles et garçons : elles apparaissent dans l'estime de soi générale et dans trois domaines particuliers de perception de soi. Ensuite — et c'est le résultat le plus intéressant — l'hypothèse selon laquelle l'apparence physique serait le domaine le plus fortement lié à l'estime de soi des jeunes n'a été que partiellement confirmée : les relations observées avec l'apparence sont élevées, mais pas davantage que celles observées avec la compétence scolaire. Autrement dit, se sentir capable de réussir à l'école compte au moins autant que l'image que l'on a de son corps. Enfin, chez les garçons, le lien entre l'estime de soi et le sentiment de compétence sociale semble s'accroître avec l'âge, alors qu'aucune relation de ce type n'a été observée pour le domaine des relations sentimentales.",
      "Pour les parents et les enseignants, le message est double. Valoriser un adolescent ne passe pas seulement par des compliments sur son apparence — terrain fragile à cet âge — mais aussi, et peut-être surtout, par des expériences de réussite scolaire réelles et reconnues. Et parce que les profils diffèrent selon le sexe et l'âge, une même parole n'aura pas le même effet sur une fille de 13 ans et sur un garçon de 17 ans : c'est en observant dans quel domaine un jeune se sent fragile que l'on peut l'aider le plus juste.",
      "Sources :\n[1] Seidah, A., Bouffard, T. & Vezeau, C. (2004). « Perceptions de soi à l'adolescence : différences entre filles et garçons ». Enfance, 56(4), 405–420. Presses Universitaires de France. DOI : 10.3917/enf.564.0405 — repéré et vérifié sur Cairn.info. https://shs.cairn.info/revue-enfance1-2004-4-page-405?lang=fr"
    ]
  },
  {
    id: 17,
    categorie: "Éducation",
    titre: "Réussir à l'école malgré un milieu défavorisé : ce que la famille change vraiment",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "Pourquoi certains adolescents de milieux défavorisés réussissent-ils brillamment à l'école, là où le déterminisme social prédirait l'échec ? En 1997, deux chercheuses ont étudié 317 collégiens en réussite scolaire issus de milieux défavorisés : leurs pratiques éducatives familiales, leur estime de soi et leurs compétences cognitives racontent une tout autre histoire que celle des « dons ».",
    contenu: [
      "On parle habituellement d'échec plutôt que de réussite, écrivent Nathalie Oubrayrie et Odette Lescarret en ouverture de leur article publié en 1997 dans Spirale — Revue de recherches en éducation. Or les situations de « réussite paradoxale » existent, et elles interrogent : si tout n'est pas « joué avant six ans », qu'est-ce qui, à l'adolescence, fait la différence ? Les auteures se sont centrées sur l'interaction entre trois facteurs : les pratiques éducatives des parents, le niveau d'estime de soi des adolescents et leurs compétences cognitives — définies ici par le style cognitif de dépendance/indépendance à l'égard du champ, c'est-à-dire la capacité à analyser une situation en se dégageant de son contexte immédiat.",
      "Le point de départ des auteures est clair : l'estime de soi et les compétences cognitives constituent deux dimensions essentielles de la « personnalisation » de l'adolescent, et elles s'avèrent très tôt déterminantes dans la réussite scolaire. La question devient alors pratique : en quoi les pratiques éducatives de la famille facilitent-elles ou freinent-elles la dynamique de ces processus psychologiques ? En étudiant des adolescents qui réussissent malgré un contexte social défavorable, l'étude montre que la famille conserve un rôle propre dans le rapport de l'enfant au savoir : elle met en place — ou non — des « fonctions éducatives favorables aux stratégies de réussite ». La réussite de ces collégiens ne s'explique donc ni par un don inné, ni par la seule école : elle se construit aussi dans la manière dont la famille accompagne, valorise et structure le travail et la confiance de l'adolescent.",
      "Pour les familles, c'est une nouvelle encourageante et exigeante à la fois : nul besoin d'être fortuné ou diplômé pour soutenir la réussite de son enfant — ce qui compte, ce sont des pratiques : l'intérêt porté au travail scolaire, la valorisation des efforts, un cadre qui développe l'autonomie de pensée. Pour les écoles, l'étude rappelle que l'adolescence n'est pas un âge où « tout est joué » : estime de soi et compétences de contrôle cognitif y prennent une dynamique telle que la suite du parcours peut encore s'en infléchir — à condition d'être accompagnées.",
      "Sources :\n[1] Oubrayrie, N. & Lescarret, O. (1997). « Pratiques éducatives, estime de soi et compétences cognitives : étude de la réussite scolaire des adolescents issus de milieux défavorisés ». Spirale — Revue de recherches en éducation, n° 20, 7–24 — repéré et vérifié sur Persée. https://www.persee.fr/doc/spira_0994-3722_1997_num_20_1_1589"
    ]
  },
  {
    id: 16,
    categorie: "Psychologie",
    titre: "« Il suffit d'y croire » ? Ce que 365 915 élèves révèlent sur l'état d'esprit de croissance",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "Croire que l'intelligence se développe par l'effort rendrait les élèves meilleurs : c'est la promesse séduisante de l'« état d'esprit de croissance » (growth mindset). En 2018, deux méta-analyses publiées dans Psychological Science ont passé 273 études au crible. Verdict : l'effet existe, mais il est faible — sauf, peut-être, pour les élèves qui en ont le plus besoin.",
    contenu: [
      "Les « états d'esprit » (ou théories implicites) sont les croyances que l'on entretient sur la nature de nos aptitudes : l'intelligence est-elle fixe, ou peut-elle se développer avec l'effort ? Selon la théorie, les élèves dotés d'un état d'esprit de croissance obtiendraient de meilleurs résultats scolaires que ceux qui croient leurs capacités figées. Victoria Sisk et ses collègues (Case Western Reserve University et Michigan State University) ont voulu mesurer cet effet sans complaisance, à travers deux méta-analyses — des études qui combinent statistiquement les résultats de centaines de recherches antérieures.",
      "La première méta-analyse, qui regroupe 273 études et 365 915 participants, a mesuré la force du lien entre état d'esprit et réussite scolaire : ce lien existe, mais il est faible. La seconde, portant sur 43 études et 57 155 participants, a évalué l'efficacité des interventions destinées à enseigner un état d'esprit de croissance : leur effet moyen sur la réussite est petit. Les auteures concluent sans détour que les effets globaux sont faibles pour les deux méta-analyses. Un résultat nuance toutefois ce tableau : certains éléments soutiennent l'idée que les élèves de milieu socio-économique défavorisé ou en risque d'échec scolaire pourraient tirer davantage de bénéfice de ces interventions.",
      "Pour les écoles et les familles, la leçon n'est pas d'abandonner l'idée, mais de la remettre à sa juste place. Encourager un élève à voir l'effort comme un levier reste une posture saine — elle ne remplace ni l'enseignement, ni l'entraînement, ni l'accompagnement. Et si des programmes « état d'esprit » doivent être financés, la recherche suggère de les cibler en priorité sur les élèves les plus fragiles, plutôt que de les déployer partout avec des promesses exagérées. En science comme en éducation, les solutions miracles n'existent pas : il y a des effets réels, modestes, et des contextes où ils comptent davantage.",
      "Sources :\n[1] Sisk, V. F., Burgoyne, A. P., Sun, J., Butler, J. L. & Macnamara, B. N. (2018). « To What Extent and Under Which Circumstances Are Growth Mind-Sets Important to Academic Achievement? Two Meta-Analyses ». Psychological Science, 29(4), 549–571. DOI : 10.1177/0956797617739704 — repéré via Google Scholar, vérifié sur PubMed (PMID : 29505339). https://pubmed.ncbi.nlm.nih.gov/29505339/ et https://doi.org/10.1177/0956797617739704"
    ]
  },


  {
    id: 15,
    categorie: "Psychologie",
    titre: "Un adolescent sur sept souffre d'un trouble mental — et la plupart ne reçoivent aucune aide",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "Un jeune sur sept. Derrière ce chiffre de l'Organisation mondiale de la Santé (OMS), des millions d'adolescents souffrent en silence — et le suicide est devenu la troisième cause de décès chez les 15-29 ans.",
    contenu: [
      "À l'échelle mondiale, un adolescent âgé de 10 à 19 ans sur sept (14 %) souffre d'un trouble mental, selon la fiche d'information de l'OMS publiée le 1er septembre 2025. Ces troubles représentent à eux seuls 15 % de la charge mondiale de morbidité dans cette tranche d'âge. Et pourtant, souligne l'OMS, ils restent « en général négligés et ne sont pas traités ».",
      "Les troubles anxieux sont les plus répandus : ils touchent environ 4,1 % des 10-14 ans et 5,3 % des 15-19 ans. La dépression concerne, elle, 1,3 % des 10-14 ans et 3,4 % des 15-19 ans. Avec les troubles du comportement, ces affections figurent parmi les principales causes de morbidité et de handicap chez les adolescents. Et lorsque ces troubles ne sont pas pris en charge à l'adolescence, leurs conséquences se font sentir jusqu'à l'âge adulte : santé physique et mentale fragilisée, scolarité perturbée, possibilités réduites de mener une vie épanouissante.",
      "Le chiffre le plus brutal tient en une phrase : le suicide est la troisième cause de décès chez les jeunes de 15 à 29 ans. Parmi les facteurs de risque identifiés par l'OMS figurent l'usage nocif de l'alcool, la maltraitance pendant l'enfance, la stigmatisation qui décourage de demander de l'aide et les obstacles à l'accès aux soins. Autrement dit, une partie de ces drames peut être évitée — à condition de repérer et d'accompagner à temps.",
      "L'adolescence concentre les bouleversements : changements physiques, émotionnels et sociaux, exploration de l'identité, pression pour se conformer aux pairs. L'OMS cite aussi la pauvreté, la violence — en particulier la violence sexuelle et le harcèlement — et une éducation sévère parmi les risques connus. Plus les facteurs de risque s'accumulent, plus l'impact potentiel sur la santé mentale est important. À l'inverse, un environnement protecteur et favorable au sein de la famille, de l'école et de la communauté joue un rôle déterminant.",
      "Pour l'OMS, la réponse tient en trois axes : promouvoir l'apprentissage socioaffectif et le bien-être psychologique, détecter tôt les troubles, et privilégier les approches non pharmacologiques, dans le respect des droits de l'enfant. L'initiative « Helping Adolescents Thrive » (HAT), menée conjointement par l'OMS et l'UNICEF, aide les pays à renforcer leurs politiques et leurs programmes en ce sens. Le message est clair : attendre que « ça passe » n'est pas une stratégie. Écouter, repérer, orienter — c'est dès l'adolescence que beaucoup se joue.",
      "Sources :\n[1] Organisation mondiale de la Santé (OMS). « Santé mentale des adolescentes et des adolescents », fiche d'information, 1er septembre 2025. https://www.who.int/fr/news-room/fact-sheets/detail/adolescent-mental-health\n[2] Institute for Health Metrics and Evaluation (IHME). *Global Burden of Disease (GBD) 2021*, base de données en ligne, Seattle, 2024 (données citées par l'OMS). https://vizhub.healthdata.org/gbd-results/"
    ]
  },

  {
    id: 14,
    categorie: "Psychologie",
    titre: "12 milliards de journées de travail perdues chaque année : le prix silencieux de la dépression et de l'anxiété",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "C'est un absentéisme massif, mais invisible : selon l'OMS, la dépression et l'anxiété coûtent chaque année 12 milliards de journées de travail à l'économie mondiale — 1 000 milliards de dollars de productivité perdue.",
    contenu: [
      "Le calcul donne le vertige. À l'échelle mondiale, on estime que 12 milliards de journées de travail sont perdues chaque année à cause de la dépression et de l'anxiété, selon la fiche d'information de l'OMS sur la santé mentale au travail, mise à jour le 15 septembre 2026. Le coût : 1 000 milliards de dollars américains de productivité perdue — chaque année.",
      "En 2023, environ 16 % des adultes en âge de travailler vivaient avec un trouble mental, selon les estimations reprises par l'OMS. Près de 60 % de la population mondiale occupe un emploi : la santé mentale au travail n'est donc pas un sujet de niche, mais un enjeu qui traverse toutes les entreprises, toutes les administrations, tous les métiers. L'OMS rappelle qu'un travail décent peut protéger la santé mentale — revenu, sentiment de confiance et d'utilité, relations positives, routines structurées — mais que de mauvaises conditions produisent l'effet inverse.",
      "Parmi les risques psychosociaux recensés par l'OMS figurent les charges de travail excessives, les horaires longs ou rigides, le manque d'autonomie, l'insécurité de l'emploi et les rémunérations insuffisantes, mais aussi la violence, le harcèlement, la discrimination et le faible soutien des collègues ou de la hiérarchie. L'Organisation souligne en outre que plus de la moitié de la main-d'œuvre mondiale travaille dans l'économie informelle, sans protection réglementaire en matière de santé et de sécurité, souvent avec de longues heures et peu ou pas d'accès aux protections sociales ou financières.",
      "L'OMS ne se contente pas de constater. Ses lignes directrices sur la santé mentale au travail recommandent notamment de former les managers à repérer un collaborateur en détresse et à y répondre, de former les travailleurs pour améliorer les connaissances et réduire la stigmatisation, et d'aménager concrètement le travail : horaires flexibles, temps supplémentaire pour certaines tâches, programmes de retour progressif après un arrêt lié à la santé mentale. Le message adressé aux dirigeants comme aux États est limpide : prévenir coûte infiniment moins cher que de perdre des milliards de journées.",
      "Sources :\n[1] Organisation mondiale de la Santé (OMS). « Mental health at work » (La santé mentale au travail), fiche d'information, mise à jour du 15 septembre 2026. https://www.who.int/news-room/fact-sheets/detail/mental-health-at-work\n[2] Organisation mondiale de la Santé (OMS). *WHO guidelines on mental health at work* (Lignes directrices de l'OMS sur la santé mentale au travail), Genève, 2022 — recommandations présentées dans la fiche d'information ci-dessus."
    ]
  },

  {
    id: 13,
    categorie: "Éducation",
    titre: "Un élève sur trois est harcelé chaque mois : l'UNESCO tire la sonnette d'alarme",
    auteur: "Stanley Mazile",
    date: "2026-11-28",
    resume: "Un élève sur trois, chaque mois. Le harcèlement scolaire n'est pas une affaire de cour de récréation : c'est un phénomène mondial, documenté par l'UNESCO, qui abîme les apprentissages, la santé mentale — et parfois des vies.",
    contenu: [
      "Près d'un élève sur trois dans le monde déclare avoir été agressé physiquement au moins une fois au cours de l'année. Et chaque mois, le harcèlement touche un élève sur trois. Ces chiffres proviennent du rapport mondial de l'UNESCO « Apprendre et s'épanouir en sécurité », présenté en novembre 2024 à l'occasion de la Journée internationale contre la violence et le harcèlement en milieu scolaire. Le cyberharcèlement, lui, est de plus en plus répandu : il touche désormais un enfant sur dix, et il ne s'arrête plus aux portes de l'école — il se poursuit et s'amplifie en ligne.",
      "Les conséquences ne se mesurent pas seulement en résultats scolaires. Selon l'UNESCO, les victimes de harcèlement sont deux fois plus susceptibles de souffrir de solitude grave, d'insomnie et de pensées suicidaires. La violence à l'école affecte en outre de manière disproportionnée certains groupes d'élèves, en fonction de leur sexe, de leur statut socio-économique ou d'autres marqueurs identitaires : les filles restent particulièrement vulnérables aux violences basées sur le genre.",
      "Face à ce constat, l'arsenal juridique reste étonnamment mince : seuls 32 États — 16 % des pays — se sont dotés d'un cadre juridique complet pour lutter contre la violence à l'école. « À l'école, chaque enfant devrait se sentir respecté, accepté et en sécurité, afin de pouvoir apprendre et s'épanouir », a déclaré Audrey Azoulay, Directrice générale de l'UNESCO, en appelant à ériger cette lutte au rang de priorité éducative.",
      "L'UNESCO promeut une approche qui implique toutes les parties prenantes : les élèves, les enseignants, les familles et la communauté locale dans son ensemble, pour créer des environnements d'apprentissage sûrs et respectueux. Politiques publiques, formation des enseignants, contenus éducatifs qui promeuvent la paix et le respect d'autrui : la réponse est collective ou ne sera pas. Instaurée par l'UNESCO en 2019, la Journée internationale contre la violence et le harcèlement en milieu scolaire se tient chaque premier jeudi du mois de novembre — un rappel annuel que derrière chaque statistique, il y a un enfant qui a besoin d'être protégé.",
      "Sources :\n[1] UNESCO. « Apprendre et s'épanouir en sécurité : mettre fin à la violence scolaire dans et par l'éducation » (*Safe to learn and thrive*), rapport publié en novembre 2024 — présenté par ONU Info, « Violences et harcèlement scolaires : un élève sur trois est harcelé chaque mois, l'UNESCO appelle à les protéger », 6 novembre 2024. https://news.un.org/fr/story/2024/11/1150361\n[2] UNESCO. *Au-delà des chiffres : en finir avec la violence et le harcèlement à l'école* (*Behind the numbers*), Paris, UNESCO, 2019. https://unesdoc.unesco.org/ark:/48223/pf0000368997"
    ]
  },

  {
    id: 12,
    categorie: "Psychologie",
    titre: "Reconnaître les signes de détresse psychologique chez un proche",
    auteur: "Équipe Educa-Psy",
    date: "2026-08-10",
    resume: "Repli sur soi, changements d'humeur, perte d'intérêt : certains signes peuvent alerter sur une détresse psychologique chez une personne de notre entourage.",
    contenu: [
      "Il n'est pas toujours facile de percevoir qu'un proche traverse une période de détresse psychologique, surtout lorsque celle-ci s'installe progressivement. Certains signes, pourtant, peuvent alerter : repli sur soi, irritabilité inhabituelle, perte d'intérêt pour des activités appréciées auparavant.",
      "Des changements dans le sommeil ou l'appétit, une fatigue persistante, ou des difficultés de concentration peuvent également être des indicateurs, en particulier lorsqu'ils s'accompagnent d'un changement notable de comportement sur plusieurs semaines.",
      "Face à ces signaux, l'écoute sans jugement reste l'un des gestes les plus précieux : poser une question simple et sincère, puis laisser la personne s'exprimer à son rythme, sans chercher à minimiser ce qu'elle traverse ni à imposer des solutions toutes faites.",
      "Accompagner un proche ne signifie pas devoir tout gérer seul. Orienter vers un professionnel de la santé mentale, lorsque cela semble nécessaire, est un geste de soutien à part entière — et non un renoncement."
    ]
  },

  {
    id: 11,
    categorie: "Science",
    titre: "Ce que les neurosciences nous apprennent sur le stress",
    auteur: "Équipe Educa-Psy",
    date: "2026-08-09",
    resume: "Le stress n'est pas seulement « dans la tête » : il déclenche des réactions physiologiques précises, que la recherche en neurosciences permet aujourd'hui de mieux comprendre.",
    contenu: [
      "Face à une menace perçue, réelle ou imaginée, notre cerveau déclenche une cascade de réactions physiologiques : libération d'hormones comme le cortisol, accélération du rythme cardiaque, mobilisation de l'énergie disponible. C'est la réponse de stress, héritée de notre évolution.",
      "Ce mécanisme, utile ponctuellement pour faire face à un danger immédiat, devient problématique lorsqu'il s'active de façon chronique. Un stress prolongé peut affecter la mémoire, la concentration, le sommeil et même le système immunitaire.",
      "Les neurosciences montrent aussi que le cerveau conserve une grande capacité d'adaptation : des pratiques comme la respiration consciente, l'activité physique régulière ou le soutien social permettent de moduler concrètement la réponse au stress.",
      "Comprendre ces mécanismes ne relève donc pas seulement de la curiosité scientifique : c'est aussi un outil précieux pour mieux accompagner les personnes exposées à des situations stressantes de façon répétée."
    ]
  },

  {
    id: 10,
    categorie: "Éducation",
    titre: "Le soutien psychosocial à l'école : un pilier trop souvent oublié",
    auteur: "Équipe Educa-Psy",
    date: "2026-08-08",
    resume: "Au-delà des apprentissages académiques, le bien-être émotionnel des élèves conditionne leur réussite scolaire. Comment les établissements peuvent-ils mieux intégrer le soutien psychosocial ?",
    contenu: [
      "L'école est bien plus qu'un lieu de transmission de savoirs : c'est aussi un espace où se construisent la confiance en soi, les relations sociales et l'équilibre émotionnel des enfants et adolescents. Pourtant, le soutien psychosocial reste souvent relégué au second plan face aux priorités académiques.",
      "Dans les contextes marqués par l'instabilité, la précarité ou des événements difficiles, cette dimension devient pourtant essentielle. Un enfant en détresse psychologique aura plus de mal à se concentrer, à mémoriser ou à interagir sereinement avec ses pairs, quelle que soit la qualité de l'enseignement reçu.",
      "Créer des espaces d'écoute, former les enseignants à repérer les signes de mal-être, et proposer des activités collectives — jeux coopératifs, cercles de parole, ateliers créatifs — sont autant de leviers accessibles pour renforcer le bien-être scolaire, sans nécessiter de moyens considérables.",
      "Les organisations spécialisées en soutien psychosocial ont un rôle clé à jouer aux côtés des écoles : accompagner les équipes pédagogiques, outiller les familles et créer des ponts entre santé mentale et éducation — un investissement qui profite, à terme, à toute la communauté éducative."
    ]
  },

  {
    id: 9,
    categorie: "Technologie",
    titre: "L'intelligence artificielle peut-elle vraiment aider le secteur humanitaire ?",
    auteur: "Équipe Educa-Psy",
    date: "2026-08-05",
    resume: "Traduction automatique, analyse de données, optimisation logistique : l'intelligence artificielle ouvre de nouvelles possibilités pour les organisations humanitaires — avec ses limites.",
    contenu: [
      "De la traduction automatique à l'analyse de grandes quantités de données, l'intelligence artificielle s'invite progressivement dans les pratiques des organisations humanitaires. Elle promet de faire gagner un temps précieux dans des contextes où chaque ressource compte.",
      "Sur le terrain, ces outils peuvent aider à identifier plus rapidement les besoins prioritaires d'une population, à traduire des échanges avec des bénéficiaires ne partageant pas la même langue, ou encore à optimiser la distribution de ressources limitées.",
      "Ces technologies ne remplacent cependant ni le jugement humain ni la relation de confiance construite sur le terrain. Elles comportent aussi des risques : biais dans les données, dépendance technologique, ou enjeux de confidentialité pour des populations déjà vulnérables.",
      "L'enjeu pour les organisations n'est donc pas d'adopter l'intelligence artificielle à tout prix, mais de l'intégrer avec discernement, en gardant l'humain — bénéficiaires comme intervenants — au centre des décisions."
    ]
  },

  {
    id: 8,
    categorie: "Psychologie",
    titre: "La résilience communautaire : se relever ensemble face à l'adversité",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-25",
    resume: "Face aux crises, ce sont souvent les liens communautaires qui permettent aux individus de tenir et de se reconstruire. Un regard sur la résilience collective.",
    contenu: [
      "La résilience est souvent envisagée comme une capacité individuelle à surmonter l'adversité. Pourtant, dans de nombreux contextes de crise, c'est la dimension collective de la résilience qui joue un rôle déterminant dans la capacité des populations à se relever.",
      "L'entraide, les réseaux de solidarité familiale et communautaire, les traditions culturelles partagées constituent autant de ressources qui permettent à une communauté de traverser des épreuves difficiles — catastrophe naturelle, crise économique, instabilité prolongée.",
      "Ces dynamiques ne s'improvisent pas : elles reposent sur des liens sociaux construits dans la durée, sur la confiance entre les membres d'une communauté, et sur des espaces où la parole et l'entraide peuvent circuler librement.",
      "Soutenir la résilience communautaire, c'est donc aussi investir dans le tissu social lui-même — activités collectives, espaces de dialogue, initiatives culturelles partagées — autant que dans l'accompagnement individuel des personnes affectées."
    ]
  },

  {
    id: 7,
    categorie: "Éducation",
    titre: "Apprendre par l'art : ce que la créativité change dans l'éducation",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-22",
    resume: "Dessiner, jouer, raconter des histoires : les approches créatives ouvrent des chemins d'apprentissage différents, en particulier pour les enfants en difficulté.",
    contenu: [
      "Toutes les formes d'intelligence ne s'expriment pas de la même façon sur les bancs de l'école. Pour de nombreux enfants, les approches créatives — dessin, théâtre, musique, écriture — offrent un accès à l'apprentissage bien plus naturel que les méthodes purement académiques.",
      "L'art permet d'exprimer ce que les mots peinent parfois à traduire, en particulier chez les enfants ayant vécu des expériences difficiles. Il devient alors à la fois un outil pédagogique et un espace d'expression émotionnelle sécurisant.",
      "Les ateliers créatifs favorisent également la coopération, la confiance en soi et la persévérance : autant de compétences transversales essentielles à la réussite scolaire, au-delà des matières enseignées.",
      "Intégrer davantage la créativité dans les pratiques éducatives ne signifie pas remplacer les apprentissages fondamentaux, mais les enrichir. C'est précisément à cette intersection entre éducation et art que se situent de nombreuses initiatives communautaires aujourd'hui."
    ]
  },

  {
    id: 6,
    categorie: "Psychologie",
    titre: "L'art-thérapie expliquée : quand créer devient soigner",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-08",
    resume: "Peinture, théâtre, musique, écriture : l'art-thérapie utilise la création comme outil d'expression et de reconstruction psychologique.",
    contenu: [
      "L'art-thérapie s'appuie sur un principe simple : le processus créatif peut devenir un langage à part entière, capable d'exprimer ce que les mots seuls ne suffisent pas toujours à traduire.",
      "Encadrée par un professionnel formé, la pratique artistique — peinture, sculpture, théâtre, musique, écriture — permet d'explorer des émotions difficiles dans un cadre sécurisant, sans pression de performance ni jugement sur le résultat final.",
      "Cette approche est particulièrement précieuse auprès de personnes ayant vécu des expériences traumatiques, chez qui la verbalisation directe peut être difficile, douloureuse, voire impossible dans un premier temps.",
      "Au-delà de son usage thérapeutique individuel, l'art-thérapie a aussi une dimension collective forte : les ateliers de groupe créent des espaces de rencontre, de solidarité et de reconstruction du lien social, particulièrement précieux dans les contextes de post-crise."
    ]
  },

  {
    id: 5,
    categorie: "Technologie",
    titre: "Enseigner à distance : quels outils numériques choisir ?",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-15",
    resume: "Plateformes de visioconférence, contenus hors ligne, messageries simples : bien choisir ses outils numériques fait souvent la différence en enseignement à distance.",
    contenu: [
      "L'enseignement à distance s'est imposé comme une réalité durable dans de nombreux contextes, qu'il s'agisse de crises ponctuelles ou de zones difficiles d'accès. Mais tous les outils numériques ne se valent pas selon les besoins et les moyens disponibles.",
      "Dans les environnements à connexion limitée, privilégier des contenus téléchargeables ou envoyés par messagerie simple est souvent plus efficace qu'une plateforme de visioconférence exigeante en bande passante. L'essentiel reste que l'outil serve la pédagogie, et non l'inverse.",
      "La simplicité d'utilisation est également déterminante : un outil trop complexe décourage aussi bien les enseignants que les élèves et leurs familles, en particulier lorsque l'accompagnement technique est limité.",
      "Avant de choisir un outil, mieux vaut donc partir des besoins réels du terrain — accès à internet, niveau de compétence numérique, contraintes horaires des familles — plutôt que des solutions les plus populaires ou les plus sophistiquées."
    ]
  },

  {
    id: 4,
    categorie: "Science",
    titre: "Santé mentale et changement climatique : un lien scientifique de plus en plus documenté",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-18",
    resume: "Éco-anxiété, stress post-catastrophe, incertitude face à l'avenir : la recherche s'intéresse de plus en plus aux effets psychologiques du changement climatique.",
    contenu: [
      "Le changement climatique n'affecte pas uniquement les écosystèmes et les infrastructures : un nombre croissant d'études scientifiques s'intéresse également à ses répercussions sur la santé mentale, individuelle et collective.",
      "Les catastrophes naturelles répétées peuvent générer un stress durable, tandis que l'incertitude face à l'avenir alimente chez certains un sentiment d'anxiété parfois appelé « éco-anxiété », en particulier chez les jeunes générations.",
      "Les populations déjà vulnérables — en raison de leur situation économique ou géographique — sont souvent les plus exposées à ces impacts psychologiques, alors qu'elles disposent généralement de moins de ressources pour y faire face.",
      "Intégrer la dimension psychosociale dans les stratégies d'adaptation climatique apparaît donc de plus en plus comme une nécessité, et non comme un simple complément aux réponses techniques et environnementales."
    ]
  },

  {
    id: 3,
    categorie: "Éducation",
    titre: "Réduire la fracture numérique : l'éducation face au défi du tout-numérique",
    auteur: "Équipe Educa-Psy",
    date: "2026-07-02",
    resume: "Accès inégal à internet, au matériel informatique, aux compétences numériques : la fracture numérique continue de creuser les inégalités éducatives.",
    contenu: [
      "La transition numérique de l'éducation s'est accélérée ces dernières années, mais elle n'a pas bénéficié à tous de la même manière. Dans de nombreuses régions, l'accès à internet, à un ordinateur ou même à l'électricité reste un obstacle majeur à l'apprentissage en ligne.",
      "Cette fracture numérique ne se limite pas à l'équipement : elle concerne aussi les compétences. Savoir utiliser un outil numérique de façon pertinente et sécurisée s'apprend, et cet apprentissage reste inégalement réparti entre les élèves, les familles et même les enseignants.",
      "Des solutions existent pourtant : centres communautaires équipés, contenus pédagogiques téléchargeables pour un usage hors ligne, formations aux compétences numériques de base pour les familles. Ces initiatives, souvent portées par des associations locales, permettent de limiter les effets de cette fracture.",
      "Réduire les inégalités numériques dans l'éducation est un enjeu de justice sociale autant que pédagogique. Il ne s'agit pas seulement de donner accès à la technologie, mais de garantir que chaque élève puisse réellement en bénéficier."
    ]
  },

  {
    id: 2,
    categorie: "Science",
    titre: "La science citoyenne : et si la recherche s'ouvrait à tous ?",
    auteur: "Équipe Educa-Psy",
    date: "2026-06-30",
    resume: "Observer des oiseaux, cartographier une région, contribuer à des bases de données scientifiques : la science citoyenne permet à chacun de participer à la recherche.",
    contenu: [
      "La science citoyenne désigne l'ensemble des projets de recherche auxquels des volontaires, sans formation scientifique préalable, peuvent contribuer activement : observation d'espèces, collecte de données environnementales, ou analyse d'images.",
      "Ces initiatives permettent aux chercheurs de rassembler des volumes de données difficiles à obtenir autrement, tout en rapprochant le grand public des démarches scientifiques, souvent perçues comme lointaines ou inaccessibles.",
      "Au-delà de la contribution scientifique elle-même, ces projets ont aussi une valeur éducative : ils permettent d'apprendre en faisant, et de développer un regard critique et curieux sur le monde qui nous entoure.",
      "Dans un contexte où la confiance envers la science est parfois fragilisée, ces démarches participatives offrent une piste intéressante pour rapprocher recherche scientifique et société civile."
    ]
  },

  {
    id: 1,
    categorie: "Technologie",
    titre: "Vie privée en ligne : les réflexes essentiels à adopter",
    auteur: "Équipe Educa-Psy",
    date: "2026-06-28",
    resume: "Mots de passe, réseaux sociaux, partage d'informations personnelles : quelques bons réflexes suffisent à mieux protéger sa vie privée en ligne.",
    contenu: [
      "À mesure que nos vies s'organisent de plus en plus autour du numérique, la protection de la vie privée en ligne devient une compétence essentielle, au même titre que la lecture ou le calcul.",
      "Utiliser des mots de passe différents et robustes pour chaque compte, activer la double authentification lorsque c'est possible, et réfléchir avant de partager des informations personnelles sur les réseaux sociaux sont des réflexes simples mais souvent négligés.",
      "Il est également utile de vérifier régulièrement les paramètres de confidentialité de ses applications, et de rester attentif aux tentatives d'hameçonnage — ces emails ou messages frauduleux qui demandent des informations sensibles.",
      "Sensibiliser les jeunes comme les adultes à ces bonnes pratiques dès le plus jeune âge contribue à réduire les risques liés à l'usage du numérique, dans un environnement en ligne de plus en plus complexe."
    ]
  }

];

