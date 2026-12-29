# Versions

## 1.0.0

- Pages de confidentialité, de mentions légales et de licences ; mentions affichées seulement une fois l'éditeur renseigné.
- En-têtes de sécurité pour l'hébergement, image de partage, page d'erreur 404.
- Nouvelle version annoncée dans l'application, chargée au clic.
- Rappel de sauvegarde quand le coffre n'existe que dans un navigateur.
- Écran de secours en cas d'erreur d'affichage ou de navigateur sans chiffrement.
- Serveur : image Docker, HTTPS automatique avec Caddy, contrôle de santé, arrêt propre, clé d'enregistrement de 16 caractères au minimum.
- Paquets reproductibles de l'extension et du site, avec empreintes ; textes et images pour les boutiques.
- Synchronisation possible sur Netlify, dans une base de données, réservée au détenteur de la clé d'enregistrement.
- Les scripts ajoutés à la page par l'hébergeur sont bloqués.
- Page de contact sans adresse visible, et `security.txt` pour signaler une faille.
- Protection contre l'injection de code renforcée : Trusted Types, aucun style libre, page isolée des autres sites. Attaques rejouées à chaque modification (`e2e/security.mjs`).
- Au réveil d'un ordinateur, le premier geste verrouille un coffre resté ouvert trop longtemps.
- L'écran du code 2FA se ferme au bout de trois minutes et oublie la clé.
- Journal limité à 1 000 événements et 200 notifications ; un coffre trop gros pour le serveur est refusé clairement.
- Avertissement propre à Safari, qui peut effacer un site resté sept jours sans visite.
- `npm run verify:live` compare le site en ligne au code source.
- Test permanent : un coffre créé avec la 0.6 s'ouvre toujours.

## 0.6.0

Recherche rapide, parcours de la démo, rotation plus visuelle, essais avec les moteurs de Safari et Firefox.

## 0.5.0 et avant

Coffre chiffré, moteur de rotation, synchronisation, extension, surveillance des fuites, codes 2FA, mode hors ligne, accueil en 3D.
