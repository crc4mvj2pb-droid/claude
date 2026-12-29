# Architecture

## Exigences

- Fonctionnelles : importer un document, reconstruire un bâtiment modifiable, le visiter, le comparer, le rendre, l'exporter, vendre des crédits et des abonnements.
- Non fonctionnelles : ne jamais perdre un crédit ni un projet, garder les plans privés, tenir la charge en ajoutant des machines, rester utilisable sur téléphone.
- Contrainte : aucun modèle génératif du marché ne restitue des murs à la bonne place. Une image ou un maillage « inspiré » du plan ne répond pas au besoin.

## Décision centrale : un modèle paramétrique

```
 PDF, image ─► pages PNG ─► moteur géométrique ─┐
 croquis, photo ──────────► moteur de vision ───┼─► BuildingModel ─► maillages ─► vue 3D, rendu, GLB, OBJ, STL
 galerie ───────────────────────────────────────┘      (JSON)      └► plan ─────► SVG, DXF
```

`BuildingModel` (`src/engine/schema.ts`) décrit murs, ouvertures, pièces, niveaux, toiture et finitions en mètres. Tout en découle : déplacer une fenêtre met à jour la vue, le plan et les exports. `src/engine` ne dépend ni de React ni du serveur et sert aux trois consommateurs : navigateur, API, worker.

## Composants

| Élément | Rôle | Emplacement |
| --- | --- | --- |
| Next.js | Site, espace, API | `src/app` |
| Moteur | Modèle, maillage, édition, lecture de plan, exports | `src/engine` |
| Viewer | Three.js, visite, lancer de rayons | `src/components/viewer` |
| PostgreSQL | Comptes, projets, file de travaux, grand livre de crédits | `src/server/db` |
| Stockage S3 | Documents, rendus | `src/server/storage.ts` |
| Worker | Analyses et rendus Cycles | `worker/` |

## Flux d'une analyse

1. Le navigateur convertit le PDF en images et envoie les pages choisies.
2. Une transaction débite un crédit et crée le projet ; le travail entre en file.
3. Le travail est réservé par `FOR UPDATE SKIP LOCKED`, puis publie ses étapes réelles (préparation, lecture, reconstruction, vérification).
4. Succès : le modèle est enregistré. Échec ou arrêt du serveur : le crédit est rendu, une seule fois, grâce à l'unicité (motif, référence) du grand livre.

## Choix d'IA

| Approche | Verdict |
| --- | --- |
| Génération image vers image (rendus stylisés) | Belle image, mais géométrie inventée et non modifiable. Écartée. |
| Image vers maillage 3D | Objet fermé, sans intérieur ni échelle. Écartée. |
| Vision par ordinateur locale | Exacte et gratuite sur un plan propre ; fragile hors de ce cadre. Retenue par défaut. |
| Modèle de vision généraliste avec sortie structurée | Comprend croquis, textes et façades ; précision au pixel moindre. Retenu en complément, guidé par la géométrie locale. |

Le moteur de vision est écrit et typé, mais n'a pas été essayé contre l'API réelle faute de clé dans l'environnement de développement.

## Montée en charge

- Les serveurs web sont sans état : session, limites de débit et file sont en base.
- Avec `JOB_RUNNER=worker`, analyses et rendus sortent du serveur web ; on ajoute des workers pour absorber la file.
- Le rendu courant se fait sur l'appareil du client : son coût marginal est nul.
- PGlite est réservé au développement : un seul processus peut ouvrir le dossier.

## Sécurité

Mots de passe scrypt, jetons de session hachés, cookies `HttpOnly`, contrôle d'origine sur les écritures, signature réelle des fichiers vérifiée, ré-encodage des images, fichiers servis sous `CSP: sandbox`, propriété vérifiée à chaque accès. Les droits de paiement ne viennent que du webhook Stripe signé.

## Compromis et suites

- Postgres comme file : simple et transactionnel jusqu'à quelques dizaines de travaux par seconde. Au-delà, une file dédiée.
- Les fichiers passent par l'API : contrôle simple, bande passante serveur. À remplacer par des URL signées si les volumes grandissent.
- Changement de formule en cours de période : les droits changent aussitôt, les crédits au renouvellement suivant.
- À prévoir : validation des adresses e-mail, sauvegardes et supervision, partage d'un projet par lien, équipes pour la formule Agence, murs obliques dans le moteur géométrique, lecture IFC.
