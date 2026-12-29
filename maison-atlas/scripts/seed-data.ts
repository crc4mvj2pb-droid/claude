const img = (s: string) => ({ imagePlace: `/images/${s}-lieu.jpg`, imageMoment: `/images/${s}-moment.jpg`, imageDetail: `/images/${s}-matiere.jpg`, imageCampaign: `/images/${s}-campagne.jpg` });
export const PRODUCTS = [
  {
    slug: "paris", ref: "001", name: "Paris", place: "Paris, France", time: "23:18", timezone: "Europe/Paris", latitude: "48.8566° N", longitude: "2.3522° E",
    tagline: "La ville, juste après la pluie.",
    atmosphere: "L'averse vient de cesser. Les pavés brillent encore.",
    identity: "Minérale, verte, florale et musquée",
    narrative: ["Il a plu fort, puis plus rien.", "Les lumières se dédoublent sur les pavés. La Seine sent le froid et la feuille.", "Quelqu'un a laissé un parfum de fleurs blanches au coin de la rue. Vous rentrez à pied, plus lentement que d'habitude."],
    topNotes: ["Feuille de violette", "Bergamote", "Poivre rose"], heartNotes: ["Jasmin", "Facette florale de violette", "Accord de pierre mouillée"], baseNotes: ["Muscs blancs", "Cèdre discret", "Ambroxan"],
    signature: "Pierre mouillée", signatureText: "L'odeur nette du pavé quand la pluie s'arrête. Froide d'abord, puis presque douce sur la peau.",
    imageAlt: "Une place parisienne la nuit, pavés mouillés et façades illuminées", seoDescription: "PARIS 001, 23:18. Un parfum unisexe minéral, vert et musqué : feuille de violette, jasmin, accord de pierre mouillée.", ...img("paris"),
  },
  {
    slug: "london", ref: "002", name: "London", place: "Mayfair, London", time: "21:16", timezone: "Europe/London", latitude: "51.5100° N", longitude: "0.1475° W",
    tagline: "Le silence d'un grand hôtel, le soir.",
    atmosphere: "Marbre clair, fleurs fraîches. La lampe est restée allumée pour vous.",
    identity: "Élégante, poudrée, florale et enveloppante",
    narrative: ["La porte tournante referme la ville derrière vous.", "Le marbre est clair, les fleurs ont été changées ce matin. Tout est à sa place.", "Dans la chambre, le linge est frais et tendu. Vous vous asseyez au bord du lit, sans allumer davantage."],
    topNotes: ["Bergamote", "Mandarine", "Poivre rose"], heartNotes: ["Iris", "Jasmin", "Fleur d'oranger"], baseNotes: ["Muscs doux", "Santal discret", "Vanille légère", "Ambre doux"],
    signature: "Iris", signatureText: "Une matière poudrée et sèche, comme un tissu très fin. Elle donne au parfum sa tenue et son calme.",
    imageAlt: "Salon d'un hôtel le soir, lampes allumées et rideaux dorés", seoDescription: "LONDON 002, 21:16. Un parfum unisexe poudré et enveloppant : iris, fleur d'oranger, santal et muscs doux.", ...img("london"),
  },
  {
    slug: "rome", ref: "003", name: "Rome", place: "Villa privée, Rome", time: "10:36", timezone: "Europe/Rome", latitude: "41.9028° N", longitude: "12.4964° E",
    tagline: "Un jardin, avant la chaleur.",
    atmosphere: "Le soleil passe entre les oliviers. Une fontaine, quelque part.",
    identity: "Verte, aromatique, méditerranéenne et lumineuse",
    narrative: ["Le portail était ouvert.", "Au fond du jardin, l'eau tombe dans la pierre. Les feuilles d'olivier bougent à peine et la lumière fait des taches au sol.", "Vous froissez une feuille entre deux doigts. Elle est amère, verte, encore humide de la nuit."],
    topNotes: ["Bergamote", "Mandarine verte", "Petitgrain"], heartNotes: ["Feuille d'olivier", "Néroli", "Jasmin", "Accord de feuilles humides"], baseNotes: ["Muscs doux", "Ambrette", "Bois d'olivier discret"],
    signature: "Feuille d'olivier", signatureText: "Verte et légèrement amère. Elle garde la fraîcheur du matin longtemps après les agrumes.",
    imageAlt: "Oliveraie traversée par la lumière du matin", seoDescription: "ROME 003, 10:36. Un parfum unisexe vert et lumineux : bergamote, feuille d'olivier, néroli, ambrette.", ...img("rome"),
  },
  {
    slug: "tokyo", ref: "004", name: "Tokyo", place: "Villa privée, Tokyo", time: "09:24", timezone: "Asia/Tokyo", latitude: "35.6762° N", longitude: "139.6503° E",
    tagline: "Des pétales, et presque pas de vent.",
    atmosphere: "Les cerisiers entourent la maison. Un pétale traverse la pièce.",
    identity: "Florale, délicate, aérienne et légèrement amandée",
    narrative: ["La cloison glisse sans bruit.", "Dehors, tout est rose pâle. Les pétales tombent un par un, puis plus du tout, puis de nouveau.", "Le thé est encore trop chaud. Vous attendez."],
    topNotes: ["Poire", "Bergamote", "Thé blanc"], heartNotes: ["Fleur de cerisier", "Magnolia", "Jasmin"], baseNotes: ["Accord de noyau de cerise", "Muscs doux", "Touche de hinoki"],
    signature: "Accord de noyau de cerise", signatureText: "Une amande très légère, plus fraîche que sucrée. Elle donne du relief à la fleur sans l'alourdir.",
    imageAlt: "Cerisiers en fleurs vus à travers une porte en bois sombre", seoDescription: "TOKYO 004, 09:24. Un parfum unisexe floral et aérien : thé blanc, fleur de cerisier, accord de noyau de cerise, hinoki.", ...img("tokyo"),
  },
  {
    slug: "mexico", ref: "005", name: "Mexico", place: "Rooftop, Mexico City", time: "19:08", timezone: "America/Mexico_City", latitude: "19.4326° N", longitude: "99.1332° W",
    tagline: "Golden hour.",
    atmosphere: "Le toit garde la chaleur du jour. En bas, la ville s'allume.",
    identity: "Solaire, tropicale, lactée, épicée et sensuelle",
    narrative: ["Le soleil touche les toits.", "La terrasse est encore brûlante sous la main. L'air sent le fruit frais, la peau, et une épice qu'on ne nomme pas tout de suite.", "Une à une, les fenêtres s'allument. Personne ne parle de rentrer."],
    topNotes: ["Ananas frais", "Bergamote", "Touche subtile de piment rouge"], heartNotes: ["Noix de coco lactée", "Cacao amer", "Jasmin solaire"], baseNotes: ["Tonka", "Muscs doux", "Ambre crémeux", "Santal discret"],
    signature: "Accord de piment rouge", signatureText: "Une chaleur, pas une brûlure. Il réveille l'ananas, puis s'efface derrière le cacao.",
    imageAlt: "Le palais des Beaux-Arts de Mexico et la ville au coucher du soleil", seoDescription: "MEXICO 005, 19:08. Un parfum unisexe solaire et épicé : ananas frais, piment rouge, cacao amer, coco lactée.", ...img("mexico"),
  },
  {
    slug: "new-york", ref: "006", name: "New York", place: "Manhattan, New York", time: "15:42", timezone: "America/New_York", latitude: "40.7831° N", longitude: "73.9712° W",
    tagline: "L'après-midi, entre deux façades.",
    atmosphere: "Lumière sèche, taxis, pas pressés. L'ombre des immeubles tombe droite.",
    identity: "Épicée, aromatique, texturée et élégante",
    narrative: ["Le feu passe au vert, tout le monde avance.", "La lumière ne descend au sol que par bandes. Entre deux, il fait presque froid.", "Un thé noir à emporter, le col d'une veste en cuir. Vous marchez au milieu de la foule, et c'est là que vous êtes seul."],
    topNotes: ["Pamplemousse", "Poivre noir", "Cardamome"], heartNotes: ["Thé noir", "Cuir souple", "Sauge"], baseNotes: ["Vétiver", "Patchouli", "Bois de gaïac"],
    signature: "Thé noir", signatureText: "Sec, tannique, légèrement fumé. Il relie les épices du départ au cuir et aux bois.",
    imageAlt: "Gratte-ciel de Wall Street vus du sol, soleil entre les tours", seoDescription: "NEW YORK 006, 15:42. Un parfum unisexe épicé et texturé : pamplemousse, thé noir, cuir souple, vétiver.", ...img("new-york"),
  },
];
/** Valeurs PROVISOIRES : à confirmer dans l'administration avant l'ouverture. */
export const FORMATS = [{ label: "50 ml", volumeMl: 50, priceCents: 9500, stock: 24 }, { label: "100 ml", volumeMl: 100, priceCents: 14500, stock: 12 }];
export const SHIPPING = [
  { name: "Livraison France et Belgique", countries: ["FR", "BE"], priceCents: 690, freeFromCents: 15000, delay: "Délai à confirmer", position: 1 },
  { name: "Livraison Europe", countries: ["DE", "AT", "BG", "CY", "HR", "DK", "ES", "EE", "FI", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "CZ", "RO", "SK", "SI", "SE"], priceCents: 690, freeFromCents: null, delay: "Délai à confirmer", position: 2 },
];
export const ARTICLES = [
  {
    slug: "odeur-de-la-pluie", title: "Pourquoi la pluie a une odeur", category: "Matières premières", cover: "/images/paris-matiere.jpg", coverAlt: "Pavés sombres et brillants", productSlug: "paris",
    excerpt: "Elle porte un nom depuis 1964 : le pétrichor. Et ce n'est pas l'eau que l'on sent.",
    body: `Avant l'orage, l'air change. Après l'orage, c'est le sol.

En 1964, deux chercheurs australiens, Isabel Joy Bear et Richard Grenfell Thomas, donnent un nom à cette odeur dans la revue *Nature* : le **pétrichor**, du grec *petra*, la pierre, et *ichor*, le sang des dieux.

## Ce n'est pas l'eau que l'on sent

La pluie elle-même n'a presque pas d'odeur. Elle libère celle des autres. Par temps sec, les plantes déposent des huiles sur la terre et les pierres. Les premières gouttes les soulèvent.

S'y ajoute la **géosmine**, une molécule produite par des bactéries du sol. Notre nez y est d'une sensibilité étonnante : quelques milliardièmes de gramme suffisent.

## Et sur les pavés ?

En ville, la terre est loin. Reste la pierre, le métal, les feuilles des quais, la poussière chaude soudain refroidie. L'odeur devient plus nette, plus minérale.

C'est cette version-là que cherche [PARIS 001](/parfums/paris) : un accord de pierre mouillée, posé entre la feuille de violette et les muscs blancs.`,
  },
  {
    slug: "iris-une-odeur-de-patience", title: "L'iris, une odeur de patience", category: "Matières premières", cover: "/images/london-matiere.jpg", coverAlt: "Fleur d'iris blanc", productSlug: "london",
    excerpt: "Le parfum d'iris ne vient pas de la fleur. Il faut des années, et une racine.",
    body: `On imagine une fleur. C'est un rhizome.

La matière que les parfumeurs appellent iris se trouve sous la terre, dans la tige souterraine de la plante. Fraîche, elle ne sent presque rien.

## Attendre

Une fois récoltés, les rhizomes sont pelés, séchés, puis conservés pendant plusieurs années, trois en général. C'est pendant ce temps que se forment les **irones**, les molécules qui donnent à l'iris son odeur poudrée, boisée, un peu froide.

On en tire ensuite une matière solide à température ambiante, que l'on nomme *beurre d'iris*. C'est l'une des plus coûteuses de la parfumerie.

## Une texture plus qu'une fleur

L'iris rappelle le papier, la poudre, un tissu propre et sec. Dans [LONDON 002](/parfums/london), il tient ce rôle : celui du linge tendu dans une chambre où quelqu'un a pensé à tout.`,
  },
  {
    slug: "cerisier-la-fleur-presque-muette", title: "Le cerisier, fleur presque muette", category: "Inspirations olfactives", cover: "/images/tokyo-matiere.jpg", coverAlt: "Branches de cerisier en fleurs", productSlug: "tokyo",
    excerpt: "Les cerisiers que l'on photographie le plus ne sentent presque rien. Alors, que met-on dans un flacon ?",
    body: `Sous un *somei-yoshino*, la variété la plus plantée au Japon, il faut s'approcher très près. L'odeur est là, mais à peine.

## Composer une absence

Un parfum de fleur de cerisier est donc une interprétation. On part de ce que l'on voit autant que de ce que l'on sent : une couleur pâle, de l'air entre les branches, quelque chose qui ne dure pas.

Il existe pourtant un indice. Au Japon, les feuilles de certains cerisiers se conservent dans le sel et enveloppent des gâteaux, les *sakura mochi*. En séchant, elles développent de la **coumarine** : une odeur douce, entre le foin et l'amande.

## Le noyau plutôt que le fruit

C'est cette direction que suit [TOKYO 004](/parfums/tokyo). Pas de cerise sucrée : un accord de noyau, amandé et léger, sous la poire et le thé blanc. Avec une touche de hinoki, le cyprès des maisons et des bains.`,
  },
  {
    slug: "l-heure-doree", title: "Ce que l'heure dorée fait à une ville", category: "Voyages", cover: "/images/mexico-moment.jpg", coverAlt: "La tour Latino-américaine de Mexico au coucher du soleil", productSlug: "mexico",
    excerpt: "Vingt minutes, parfois moins. Le temps que la lumière traverse assez d'air pour changer de couleur.",
    body: `Quand le soleil descend, sa lumière traverse une couche d'atmosphère plus épaisse. Le bleu se disperse en route. Il reste l'orange, le rouge, et des ombres longues.

## Une ville en hauteur

Mexico est construite à plus de 2 200 mètres d'altitude, au milieu des montagnes. Depuis un toit, on voit la lumière quitter les rues avant de quitter les façades.

## Sentir la chaleur

À cette heure, les murs rendent ce qu'ils ont reçu toute la journée. L'air du soir est frais, la pierre ne l'est pas encore. C'est ce contraste qui a donné sa forme à [MEXICO 005](/parfums/mexico) : l'ananas frais d'un côté, le cacao amer et l'ambre de l'autre, et une pointe de piment pour passer de l'un à l'autre.`,
  },
];
