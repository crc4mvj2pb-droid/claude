# Studio : flacon et images

Tous les visuels du flacon viennent d'un seul modèle paramétrique, `studio/flacon.py`. Outils : Python avec `bpy` (Blender), `numpy<2`, `pillow`, `opencv-python-headless`.

| Étape | Commande | Produit |
| --- | --- | --- |
| Étiquettes | `node studio/labels.mjs` | `public/labels/*.png`, à convertir en WebP |
| Vues fixes | `W=1120 H=1760 SPP=32 python studio/turntable.py stills 0 1` | une image de face par parfum |
| Rotation | `python studio/turntable.py seq 0 54` | 54 vues par parfum (environ une heure sur 4 cœurs) |
| Assemblage | `python studio/pack.py seq stills public/flacons` | planches WebP du site |
| Décors | `python studio/scenes.py heures <dossier>` et `portrait <dossier> <photos>` | accueil et campagne |
| Photos | `python studio/photos.py …` | recadrage et étalonnage |
| Temps réel | `python studio/export_glb.py`, puis `npx gltfpack -i flacon.glb -o public/models/flacon.glb -cc -kn -km -kv -vp 16 -vtf` (`-kv` garde les coordonnées de l'étiquette) | modèle manipulable |

## Remplacer le flacon

- **Par un modèle définitif.** Exporter un GLB dont les objets se nomment `Glass`, `GlassInner`, `Liquid`, `Tube`, `Pump`, `Collar`, `Cap`, `Label`. Le remplacer dans `public/models/`. Les matières sont dans `src/components/viewer-scene.ts`.
- **Par des photographies.** Déposer `public/flacons/<parfum>.webp` (1120 × 1760, fond transparent) et `<parfum>-s.webp` (560 × 880). Sans planches de rotation, l'image reste fixe et tout le reste fonctionne.

## Ajouter un septième parfum

1. Créer le brouillon dans l'administration.
2. Ajouter son étiquette et sa teinte dans `studio/`, puis lancer les étapes ci-dessus.
3. Ajouter son univers (couleurs, composition, révélation) dans `src/lib/worlds.ts`.
4. Compléter la fiche et la publier. La publication est refusée tant que l'étape 3 n'est pas faite.

## Photographies

Sources et licences : `src/lib/credits.json`, affiché sur `/credits`. Mettre ce fichier à jour à chaque remplacement.
