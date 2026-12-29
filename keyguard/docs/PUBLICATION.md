# Mettre KEYGUARD en ligne

## 1. Vous présenter

Remplissez `site.config.json`. Ces informations deviennent publiques.

| Champ | Contenu |
|---|---|
| `url` | adresse finale, en https |
| `publisher.name`, `address` | vous ou votre société |
| `publisher.contact` | e-mail public, aussi utilisé pour signaler une faille |
| `publisher.anonymous` | `true` si vous êtes un particulier et ne voulez pas être nommé |
| `host.*` | nom, adresse et téléphone de l'hébergeur |

Puis `npm run package` et `npm run release:check`. Le contrôle dit ce qui manque encore. Faites relire les pages légales si votre activité est commerciale.

## 2. Le site

**Netlify** : importez le dépôt, *Base directory* = `keyguard`. Le reste est dans `netlify.toml`. **Cloudflare Pages** : dossier `keyguard`, commande `npm run build`, sortie `dist`. Les deux lisent `dist/_headers`, qui porte les en-têtes de sécurité. Évitez un hébergeur qui ne permet pas ces en-têtes, comme GitHub Pages.

Choisissez l'adresse définitive avant d'accueillir du monde : un coffre est attaché à l'adresse où il a été créé. En changer oblige chacun à passer par une sauvegarde.

**Synchronisation sur Netlify.** `netlify/functions/sync.mjs` garde les coffres chiffrés dans une base Netlify Database, créée au premier envoi. Elle reste fermée tant que la variable `KEYGUARD_REGISTRATION_KEY` (16 caractères au moins) n'existe pas dans *Project configuration → Environment variables*. Qui connaît cette clé peut créer un coffre sur votre compte : gardez-la pour vous. `KEYGUARD_HIBP_KEY`, facultative, active la vérification des adresses e-mail. Republiez après chaque changement de variable. Limites : 6 Mo par échange, 100 demandes par minute et par adresse ; la base consomme les crédits du compte quand un appareil est ouvert.

**Page de contact.** `contactForm: true` crée `contact.html`. Les messages arrivent dans Netlify, onglet *Forms*, si la détection des formulaires est activée. Pour être prévenu par e-mail : *Forms → Submission notifications*. À désactiver chez un autre hébergeur.

Sur un autre hébergement statique, tout fonctionne sauf la synchronisation et la vérification des adresses e-mail, qui demandent le serveur ci-dessous.

## 3. Le serveur de synchronisation (facultatif)

Il sert aussi le site : il peut remplacer l'étape 2. Il faut une machine avec Docker et un nom de domaine qui pointe vers elle.

```bash
cp .env.example .env    # domaine et clé d'enregistrement
docker compose up -d
```

Sauvegardez le volume `coffres`. Mise à jour : `git pull && docker compose up -d --build`.

## 4. L'extension (Chrome Web Store, Edge Add-ons)

Envoyez `release/keyguard-extension-<version>.zip`. Il faut un compte développeur, payant chez Google. Images : `docs/boutique/`.

**Nom** : KEYGUARD
**Résumé** : Coffre de mots de passe chiffré, remplissage et rotation automatique vérifiée.
**Catégorie** : Outils
**Description** :

> KEYGUARD garde vos mots de passe dans un coffre chiffré sur votre appareil et vous aide à les renouveler sans perdre vos accès.
>
> L'ancien mot de passe n'est jamais retiré avant que le nouveau ait été vérifié par une vraie connexion. En cas de doute, KEYGUARD garde les deux et vous le dit.
>
> - Remplissage au clic, sur l'adresse exacte du site
> - Rotation automatique pour Nextcloud, Matrix et Grafana ; accompagnée, étape par étape, pour les autres sites
> - Générateur, détection des mots de passe faibles ou réutilisés
> - Recherche dans les fuites connues, sans jamais envoyer un mot de passe
> - Codes 2FA, import depuis votre navigateur ou un autre gestionnaire
>
> Pas de compte, pas de publicité, pas de mesure d'audience. KEYGUARD n'a pas encore été audité par un tiers.

**Usage unique** : gérer, remplir et renouveler les mots de passe de l'utilisateur.

| Autorisation | Justification à donner |
|---|---|
| `activeTab` | Remplir le formulaire de l'onglet ouvert, seulement après un clic sur l'icône |
| `scripting` | Écrire l'identifiant et le mot de passe dans ce formulaire |
| Accès facultatif aux sites | Demandé adresse par adresse, quand l'utilisateur active la rotation automatique ou l'analyse des fuites, pour joindre le service concerné |

**Code distant** : non. **Données** : l'extension traite des informations d'authentification, sur l'appareil. Rien n'est transmis à l'éditeur ni vendu. **Politique de confidentialité** : `<votre adresse>/confidentialite.html`.

## 5. Avant d'inviter le public

Un gestionnaire de mots de passe engage la sécurité de ceux qui l'utilisent. KEYGUARD n'a pas eu d'audit indépendant ni d'essai sur de vrais téléphones. Présentez-le comme tel : le site le dit déjà, ne retirez cette mention qu'après l'audit.

- [ ] `npm run release:check` ne signale plus rien
- [ ] tests verts sur GitHub
- [ ] essai sur un iPhone et un Android : créer un coffre, fermer, rouvrir, hors ligne
- [ ] sauvegarde exportée puis restaurée sur le site en ligne
- [ ] l'adresse de contact reçoit bien les messages
- [ ] licence du code choisie, si le dépôt devient public (aucune pour l'instant : tous droits réservés)
- [ ] audit de sécurité avant de conseiller KEYGUARD pour des mots de passe importants
