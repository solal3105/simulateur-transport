# La communauté et les autres villes

Ce document décrit ce qui est prévu pour permettre aux joueurs de publier leurs réseaux, de les comparer et de jouer dans d'autres villes que Lyon. Les maquettes correspondantes sont sur la planche de design, pages « Communauté, téléphone », « Communauté, ordinateur » et « Communauté, la réflexion ». Le site sait déjà partager un réseau par lien, le reprendre et le comparer au sien. La communauté elle-même fonctionne aussi : publication depuis le bilan, réseaux populaires et récents, page de chaque réseau, soutiens, reprises, signalements et retrait par son auteur. Restent à faire la carte des envies, les réactions aux lignes, les défis et les autres villes.

## Le principe : le jeu reste le jeu

La communauté est un espace à part, qu'on rejoint quand on le souhaite. Elle ne touche le jeu qu'à trois endroits :

1. L'accueil propose de choisir sa ville et donne un lien vers les réseaux publiés.
2. Le bilan propose de publier son réseau, à côté du partage d'image qui existe déjà.
3. Une ligne tracée par le joueur peut être proposée sur la carte des envies au moment de la publication.

Pendant une partie, rien ne change : pas de fil, pas de notification, pas de compteur social.

## Ce qu'on partage

Deux objets seulement. Un réseau est le résultat complet d'une partie : les projets retenus, les lignes tracées, les choix de financement, le score et le coût. Une ligne est un tracé dessiné par un joueur, avec son mode, ses arrêts, son prix et son estimation de voyageurs.

## Les mécaniques retenues

- On peut soutenir un réseau, une fois par personne : ce sont les soutiens qui classent les réseaux populaires.
- On peut reprendre un réseau : il se charge dans le jeu comme point de départ, avec la mention « inspiré de ». C’est la mécanique qui fait circuler les idées et donne envie de publier.
- On peut comparer un réseau publié au sien, avec les deux cartes côte à côte, les voyageurs, le coût, le rendement et les projets en commun.
- On réagit à une ligne tracée avec trois réponses prédéfinies : « Je la prendrais », « Trop chère », « Déjà desservi ». Sans texte libre, il n’y a rien à modérer.
- Chaque mois, un défi pose une contrainte et ouvre un classement de quelques semaines, et la communauté vote pour le défi suivant.
- La carte des envies montre ce que la communauté construit le plus, projet par projet et couloir par couloir. Elle se télécharge en une page pour les élus.
- Chaque joueur a un profil léger : un pseudo, un quartier s’il le souhaite, ses réseaux publiés, les soutiens et les reprises qu’il a reçus.

## Ce qui est volontairement écarté au départ

- Les commentaires libres : ils demandent une modération humaine continue.
- Les abonnements entre joueurs et un fil personnalisé : trop tôt pour la taille de la communauté.
- Un classement général permanent : il pousse à chercher la faille plutôt qu'à réfléchir. Les classements n'existent que dans les défis, sur une durée limitée.

## Garde-fous

Les textes libres sont courts : 30 caractères pour le pseudo, 60 pour le titre, 200 pour la phrase d'intention. Un filtre de mots bloque les injures à la publication. Au troisième signalement, un réseau est masqué en attendant une vérification.

Le score, le coût et l'équilibre du budget ne viennent jamais du navigateur. La publication passe par une fonction côté serveur qui recalcule tout à partir des choix de la partie ; un réseau truqué ne peut donc pas apparaître au classement.

Il n'y a ni compte ni mot de passe. Chaque navigateur tire au hasard une clé secrète qu'il garde, et la base n'en conserve qu'une empreinte. Cette clé suffit pour publier sous un pseudo, soutenir un réseau une seule fois et retirer ses propres réseaux. Elle ne suit pas le joueur d'un appareil à l'autre : un lien de récupération par e-mail pourra s'ajouter plus tard, si le besoin s'en fait sentir.

## Les autres réseaux

Deux niveaux, pour ouvrir vite sans rien inventer.

Le tracé libre fonctionne dans n'importe quelle ville française avec des données publiques : fond de carte et réseau actuel tirés d'OpenStreetMap, habitants par carreau de 200 m de l'INSEE, emplois du recensement répartis selon la base Sirene, prix au kilomètre des chantiers récents. Le joueur y dessine ses propres lignes dans un budget. Les chantiers déjà décidés apparaissent sur la carte et ne comptent pas dans ce budget.

Le catalogue ajoute les projets réels d'une ville, avec leurs coûts et leurs fréquentations sourcés, comme pour Lyon. Il demande un travail de recherche ville par ville.

Le jeu compte cinq réseaux, chacun sur le territoire de son autorité organisatrice : TCL avec son catalogue, et en tracé libre Tisséo, Aix-Marseille-Provence, Lignes d'Azur et Île-de-France Mobilités, sur toute l'Île-de-France. `docs/villes.md` rassemble les recherches sur ces réseaux. Tisséo est en ligne depuis le 23 septembre 2026 ; les trois autres sont prêts et ouvrent à la prochaine mise en ligne (`docs/mise-en-ligne.md`).

Tous les réseaux partagent la même formule de fréquentation, choisie par un moteur sur plus d'une centaine de lignes de près de trente villes françaises, chaque réseau gardant son propre niveau (`docs/modele.md`).

Le budget d'un réseau est l'investissement prévu, moins les projets décidés déjà dessinés ou que le joueur ne peut pas construire, les bus et les lignes existantes, et ses leviers de financement viennent de ses propres recettes, selon la méthode de `docs/budgets.md`. Le jeu en montre le calcul et chaque source.

L'Île-de-France est un cas à part : l'autorité est régionale et le Grand Paris Express relève d'un autre maître d'ouvrage. Le jeu couvre toute la région, compte les lignes 15 à 18 du Grand Paris Express comme existantes, et montre le RER et les trains en fond, sans que le joueur puisse en construire.

## Le jeu libre

En commençant une partie, le joueur choisit entre le vrai budget et le jeu libre. En jeu libre, il n'y a qu'une étape, de 2026 à 2038, et pas de budget à tenir : le coût du réseau se compare seulement au budget réel du réseau sur deux mandats. Un réseau fait en jeu libre peut être publié : la forme compacte de la partie porte `x: 1`, la fonction serveur l'accepte même s'il dépasse le budget et remplit la colonne `libre` de la table `reseaux`. La communauté les liste à part, derrière l'interrupteur « Jeu libre », et les marque partout où ils se montrent : vignettes, bilan, image d'aperçu.

Toulouse a été ouverte en premier : Tisséo publie la fréquentation de chaque ligne, la formule s'y recale bien, et la ligne C, qui ouvre fin 2028, donne un vrai sujet de partie. On y joue depuis `/toulouse`, et ses réseaux publiés ont leur propre liste dans la communauté.

## L'accès anticipé

Le jeu est ouvert à tous, mais on n'y entre qu'une fois passé par l'écran « Rejoignez l'accès anticipé » : il dit que le jeu est en construction et demande, en échange, l'adresse électronique du joueur (obligatoire), ce qu'il fait (facultatif) et son engagement à signaler les bugs et les améliorations. L'écran s'ouvre la première fois qu'on commence ou reprend une partie dans un navigateur, depuis l'accueil, un lien de partage ou un réseau publié ; le navigateur retient ensuite que l'étape est faite (`lib/acces.ts`). Le mot de passe commun qui l'a précédé n'existe plus, et ceux qui l'avaient saisi passent une fois par cet écran.

L'adresse part dans la table `inscriptions`, une ligne par adresse, et le navigateur qui l'a donnée y est rattaché par la colonne `inscription` de la table `cles`. Pendant la partie, le bouton « Bug ou amélioration » de l'en-tête, le menu et le bilan ouvrent le signalement (`components/partie/Retour.tsx`) : le joueur dit s'il s'agit d'un bug ou d'une amélioration et le décrit, et le message part dans la table `retours` avec l'écran où il était, sa partie au format des liens de partage, la taille de sa fenêtre et son navigateur, rattaché à son adresse. La colonne `statut` (nouveau, vu, corrigé, écarté) se change depuis le tableau de bord de Supabase, où l'on lit adresses et signalements : le site ne peut ni les lire ni les écrire.

Deux garde-fous limitent les abus : au-delà de 120 inscriptions en une minute sur tout le site, la fonction demande de réessayer, et un navigateur envoie au plus trente signalements par jour. Les mentions légales disent ce que nous gardons et combien de temps : les adresses jusqu'à la fin de l'accès anticipé.

## Côté technique

La base est un projet Supabase dédié, « simulateur-transport », hébergé à Paris dans l'organisation gratuite TCL2040. Les tables et les règles d'accès sont dans `supabase/migrations/`. Le site lit directement les réseaux publiés et les pseudos, avec la clé publique déclarée dans `.env.example` et `netlify.toml`. Il n'écrit jamais lui-même : les règles d'accès refusent toute écriture venue du navigateur.

Toutes les écritures passent par la fonction serveur `communaute` (`supabase/functions/communaute/`). Elle reçoit la clé du navigateur, en calcule l'empreinte, puis publie, soutient, compte une reprise, enregistre un signalement ou retire un réseau, inscrit un joueur à l'accès anticipé ou enregistre un bug ou une amélioration. Avant de publier, elle relit la partie avec le code même du jeu (`lib/partie.ts`, `lib/regles.ts`, `lib/leviers.ts`, `lib/budget.ts`, `lib/budgets/`, `lib/modele.ts`, `lib/terminus.ts`, `lib/ponts.ts`, copiés par `scripts/fonction-communaute.mjs`), recalcule les lignes tracées, le score, le coût et l'équilibre du budget, et refuse un réseau en déficit, sauf en jeu libre. Elle reconnaît au tracé, comme le jeu, une ligne qui prolonge une ligne existante depuis son terminus, et une ligne qui continue, au mandat suivant, une ligne du joueur ou un prolongement du catalogue : leur première station n'est pas payée deux fois. Les compteurs de soutiens, de reprises et de signalements sont tenus par la base elle-même.

Pour recalculer les lignes, la fonction a besoin des habitants et des emplois par carreau. Ils sont rangés dans la table privée `modele`, déposés une seule fois par l'action `deposer`, qui n'accepte que les données exactes du modèle, reconnues par leur empreinte. Si ces données changent, il faut vider cette table, mettre à jour l'empreinte dans la fonction, la redéployer et redéposer les données.

Une modification de `lib/partie.ts`, `lib/regles.ts`, `lib/leviers.ts`, `lib/budget.ts`, d'un budget de `lib/budgets/`, de `lib/modele.ts` ou du catalogue doit être suivie de `node scripts/fonction-communaute.mjs`, puis d'un nouveau déploiement de la fonction, sinon le serveur et le jeu ne compteraient plus de la même façon. Après une mise à jour des lignes du réseau actuel ou du parcours d'un projet qui prolonge une ligne, on relance d'abord `node_modules/.bin/jiti scripts/terminus.ts` ; après une nouvelle extraction des ponts (`node scripts/fetch-osm.mjs <réseau> ponts`), `node_modules/.bin/jiti scripts/ponts.ts`. Une ligne peut porter trois choix du joueur que le serveur garde tels quels : `j` pour une ligne mise à part, qui ne continue pas ce qu'elle touche à son départ et paie sa première station, `b` pour une boucle, qui revient à sa première station (le tronçon qui la referme compte dans la longueur et le prix, sans station de plus ; une boucle ne prolonge rien et rien ne la continue), et `c` pour sa couleur. Le déploiement passe par le connecteur Supabase avec tous les fichiers de la copie, sauf `lib/types.ts`, qui ne sert qu'aux types ; la fonction est en version 19 depuis le 4 octobre 2026 (la longueur d'une ligne tracée est celle de son dessin, courbe comprise pour le métro, ce qui ajoute `lib/courbe.ts` à la copie).

Une partie porte sa ville : la forme compacte a un champ `w` (absent pour Lyon, pour que les liens et les réseaux publiés avant Toulouse restent lisibles), et la table `reseaux` une colonne `ville`, qui sert aux listes de la communauté. La fonction serveur recalcule chaque réseau avec les habitants, les emplois et le budget de sa ville. Elle garde les données de chaque ville dans la table `modele`, une ligne par ville, déposées une fois par l'action `deposer` avec la ville en paramètre et vérifiées par leur empreinte. Une ville ne peut être publiée que si la table `villes` la dit ouverte.

Sur la page des réseaux publiés, chaque vignette montre le réseau sur le plan OpenStreetMap de la carte du jeu, sans ses écritures et voilé de blanc (`lib/plan-sobre.ts`), avec le réseau actuel dessiné comme dans le jeu et, par-dessus, les tracés dans leurs couleurs et les stations des lignes tracées (`components/communaute/Apercu.tsx`). Le réseau actuel, ses couleurs, ses épaisseurs et ses ronds sont décrits une seule fois, dans `lib/dessin-actuel.ts`, que la carte du jeu, les aperçus, les images, les vidéos et les images des liens partagent. Ces aperçus sont des photos prises dans le navigateur du visiteur par une seule carte MapLibre cachée, l'une après l'autre, à la taille exacte de la vignette : aucune image n'est stockée sur nos serveurs. Le navigateur garde les photos (IndexedDB, 150 au plus) sous une clé qui change avec le dessin du réseau, la taille de la vignette et `VERSION`, qu'on augmente quand le dessin des aperçus change. Si le plan ne se charge pas, la vignette montre le dessin simple du réseau (`MiniCarte`). Les boutons des vignettes, soutenir, reprendre et partager, partagent leur logique avec la page du réseau (`components/communaute/Gestes.tsx`).

Depuis le bilan et la page d'un réseau publié, le joueur télécharge une image ou une vidéo de son réseau (`lib/studio.ts`, `lib/partage.ts`), au format story sur un téléphone (1080 × 1920) et paysage sur un ordinateur (1920 × 1080). Une carte MapLibre cachée photographie une fois le plan sobre et le réseau actuel, deux fois plus fin que sa taille d'écran ; les lignes du réseau, les noms des communes et les textes sont ensuite dessinés par-dessus, image par image. La vidéo suit le calendrier de la page d'un réseau (une année par 0,45 s au plus, huit secondes en tout au plus), chaque ligne se dessinant en 0,9 s l'année de son ouverture ; elle est encodée en MP4 (H.264 de préférence) par Mediabunny, sous licence MPL 2.0, que les mentions légales citent. Sur un téléphone, le fichier part dans le menu de partage ; si sa fabrication a duré trop longtemps pour que le navigateur l'ouvre encore, un bouton « Partager » le propose.

Chaque réseau publié a sa propre adresse, `/reseau/<identifiant>`, dont le titre et la description reprennent ceux du réseau pour l'aperçu sur les réseaux sociaux. L'image d'aperçu (`app/reseau/[id]/opengraph-image.tsx`) est dessinée à la demande sur le serveur, comme toutes les images des liens (`lib/apercus.tsx`) : le texte sur la couleur du réseau, et la carte, que le serveur trace lui-même en SVG faute de pouvoir faire tourner MapLibre. Il lit les tuiles vectorielles d'OpenFreeMap, les mêmes que le jeu, et n'en dessine que l'eau, la végétation, les zones habitées, les routes et les voies ferrées, avec les couleurs et les épaisseurs du style de la carte (`lib/plan-serveur.ts`) ; viennent ensuite le réseau actuel, les tracés du réseau, ses stations et les noms des communes, son titre, son auteur et ses voyageurs. Sans réponse d'OpenFreeMap, l'image garde le fond du plan et le réseau. Elle utilise la police Figtree, rangée dans `assets/polices/` avec sa licence libre, parce que le moteur d'image ne lit que les fichiers TTF. Un réseau retiré ou masqué donne l'image générique du jeu.

## Ordre de réalisation proposé

1. Le partage par lien sans compte : un réseau encodé dans l'adresse, qu'on peut ouvrir, comparer et reprendre. C'est fait. Le bilan donne une adresse qui affiche le réseau, recalculé, chez n'importe qui. Le visiteur peut partir de ce réseau pour sa propre partie : les choix du premier mandat sont chargés tout de suite, ceux du second s'ajoutent quand ce mandat commence, et une confirmation protège une partie en cours. S'il a déjà une partie, il peut aussi la comparer au réseau reçu, cartes côte à côte.
2. Supabase : publication, fil « Populaires » et « Récents », soutiens, reprises, page d'un réseau. C'est fait, avec les signalements, le retrait d'un réseau par son auteur et l'image d'aperçu des liens. En ligne depuis le 23 septembre 2026.
3. Le tracé libre à Toulouse, pour valider la chaîne de données et le recalage de la formule. C'est fait.
4. La carte des envies et les réactions aux lignes.
5. Les défis.
6. Les autres réseaux. C'est prêt : Aix-Marseille-Provence, Lignes d'Azur et Île-de-France Mobilités en tracé libre, avec une formule de fréquentation commune, un budget et des leviers sourcés pour chacun, et le jeu libre.
