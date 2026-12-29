# Attique

Un plan de maison devient un bâtiment en 3D : on en fait le tour, on le visite, on change ses matières, on calcule des rendus et on l'exporte.

## Démarrer

```bash
npm install
npm run dev
```

Le site répond sur http://localhost:3000, sans compte ni service extérieur : la base (PGlite) et les fichiers vont dans `.data/`.
Les réglages sont décrits dans `.env.example`, l'architecture et ses compromis dans `docs/architecture.md`.

```bash
npm test
```

```bash
npm run build
```

## Ce qui fonctionne sans rien brancher

| Fonction | Détail |
| --- | --- |
| Import | PDF (choix des pages), PNG, JPG, WebP, TIFF ; GLB, OBJ, STL en consultation |
| Analyse géométrique | Murs, cloisons, portes, fenêtres, pièces et échelle d'un plan net à angles droits |
| Studio | Vue orbitale, coupe par niveau, visite à hauteur d'œil, comparaison avec le plan d'origine, matières, ouvertures, murs, étages, toiture, lumière, annulation, enregistrement automatique |
| Rendu photoréaliste | Lancer de rayons dans le navigateur, enregistré dans l'espace |
| Export | PNG, SVG, GLB, OBJ, STL, DXF selon la formule |
| Comptes | Essai sans compte, inscription, projets, générations, rendus, téléchargements, crédits, suppression |

## Ce qu'il reste à brancher

| Service | Variables | Effet |
| --- | --- | --- |
| Vision (Claude) | `VISION_ENGINE=claude` et une authentification Anthropic | Croquis, façades, photos, plans complexes, noms des pièces |
| Stripe | `STRIPE_*` | Ouvre les abonnements et les crédits ; le reste du site est inchangé |
| Resend | `RESEND_API_KEY`, `EMAIL_FROM` | Mot de passe oublié |
| PostgreSQL et S3 | `DATABASE_URL`, `S3_*` | Indispensables en production |
| Blender Cycles | `RENDER_PYTHON`, `JOB_RUNNER=worker` | Rendus serveur, facturés un crédit |

Authentification Anthropic sur un poste de développement :

```bash
ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart
```

Le modèle par défaut demande une conservation des données de 30 jours chez Anthropic. Si une requête est refusée par ses filtres de sécurité, elle est rejouée automatiquement sur un autre modèle (`fallbacks: "default"` dans `src/server/analysis/vision.ts`).

Stripe, en local :

```bash
stripe listen --forward-to localhost:3000/api/stripe
```

Événements à activer : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`.

## Limites connues

- Le moteur géométrique ne lit pas les textes, les murs obliques ou courbes, ni les croquis à main levée. Il refuse alors le document et rend le crédit.
- Hauteurs, toiture et matières ne figurent pas sur un plan : elles sont supposées, listées dans l'onglet Relevé et modifiables.
- Un modèle 3D importé se regarde et se rend ; il n'est pas converti en murs modifiables. DWG, RVT et SKP ne sont pas lus.
- Prix, nom et mentions légales (CGV, éditeur, hébergeur) sont à valider avant toute vente.
- Les images du site sont des rendus Cycles des modèles de `src/engine/samples.ts`. Elles se régénèrent avec `worker/render.py` puis `npm run images`.

## Déployer sur Netlify

`netlify.toml` suffit : la base (Netlify Database) et les fichiers (Netlify Blobs) sont reconnus sans réglage. Le schéma est appliqué au déploiement depuis `netlify/database/migrations` ; toute nouvelle migration Drizzle doit y être copiée sous le nom `<horodatage>_<nom>.sql`.

Limites de cet hébergement : 18 Mo par fichier importé, 60 s par traitement (le moteur de vision demanderait une fonction d'arrière-plan) et pas de Blender, donc pas de rendu Cycles côté serveur. Le rendu par lancer de rayons dans le navigateur reste disponible.

## Le film de l'accueil

Il est calculé dans Blender (Cycles) à partir du même modèle que le studio : plan, maquette, chantier, maison, visite.

1. Végétation, à partir du paquet npm `@dgreenheck/ez-tree` 1.1.0 (MIT) : `node scripts/film-flora.mjs <paquet> <flora>`
2. `npx tsx scripts/film-job.ts <dossier du modèle> <tâche.json> <dossier des images> <flora>`
3. `python scripts/film.py <tâche.json> 0,1,…,171` (Python avec `bpy`) calcule les images. `12.33` désigne une vue entre deux images ; ce qui existe déjà est conservé. La table (images 0 à 27), où les objets bougent, est rendue par douzièmes d'image.
4. Même commande suivie de `150 geo`, sur les tiers d'image à partir de 27 : la profondeur exacte de chaque vue, un rayon par pixel.
5. `python scripts/film-tween.py <images> <vues>` produit un millier de vues du plan à la maison finie, puis trois par image pendant la visite : géométrie exacte, couleurs reprises des deux images voisines là où elles voient le même point.
6. `npx tsx scripts/film-images.ts <vues>` écrit les fichiers du site.

La page (`src/components/site/Film.tsx`) associe une vue à chaque position de défilement et n'en mélange jamais deux.

Les photographies de la galerie passent par `scripts/stills.py`, avec la même végétation.
