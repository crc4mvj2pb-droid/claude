# KEYGUARD

Prototype de gestionnaire de mots de passe avec rotation automatique. Principe directeur : **une rotation incertaine ne peut jamais faire perdre un accès.**

> Prototype non audité. N'y stockez pas vos mots de passe importants.

```bash
npm ci
npm run dev            # développement
npm test               # noyau : crypto, coffre, rotation, planificateur
npm run build          # vérification des types + build de production (dist/)
npm run server         # sert dist/ + synchronisation, sur http://127.0.0.1:8787
npm run build:extension  # extension Chrome/Edge dans dist-extension/
npm run e2e            # parcours complets dans Chromium (Playwright requis, après build)
npm run build:single   # un seul fichier HTML, pour partager la démo
```

Au premier lancement : **Explorer la démo** (13 comptes fictifs, en mémoire) ou **Créer mon coffre** (chiffré, conservé dans ce navigateur).

## Réel, simulé, absent

| | État |
|---|---|
| Coffre chiffré, mot de passe maître, code de récupération, sauvegarde | Réel |
| Générateur, analyse de robustesse, détection des réutilisations | Réel, local |
| Biométrie (WebAuthn PRF), 2FA à l'ouverture (TOTP) | Réel, coffre personnel seulement |
| Fuites (Have I Been Pwned) | Vraie source, à la demande ; testée avec des réponses simulées, pas encore contre le service en ligne |
| Moteur de rotation, planificateur, reprise après coupure | Réel |
| Rotation automatique **Nextcloud** | **Réelle**, dans l'extension : API officielle, vérifiée contre un serveur Nextcloud 31.0.5 |
| Rotation automatique des comptes de la démo | **Simulée** : services fictifs |
| Rotation des autres sites | **Guidée** : KEYGUARD prépare, vous changez sur le site, vous confirmez |
| Synchronisation entre appareils | Réelle, chiffrée de bout en bout, avec votre propre serveur |
| Extension : remplissage au clic | Réel, testé dans Chromium ; non publiée sur les boutiques |
| Import CSV (Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, LastPass) | Réel, testé sur des fichiers construits d'après ces formats |
| Historique antérieur au lancement de la démo | Données d'exemple, étiquetées |
| Applications natives (Windows, macOS, iOS, Android) | Absentes, architecture prévue |

## Essayer les trois scénarios

Dans la démo, *Automatic Rotation* → **Lancer**. Le comportement du service fictif se choisit avant le lancement.

1. **Réussite** : Tandem RH.
2. **Incertain** : Pixelane tombe en panne après avoir appliqué le changement. Attendez 12 s puis *Vérifier maintenant*.
3. **Échec** : Cinéroute répond « accepté » sans rien changer ; KEYGUARD le détecte.

Courrielo arrive à échéance deux minutes après l'ouverture : le planificateur le lance seul.

## Extension

`npm run build:extension`, puis `chrome://extensions` → mode développeur → **Charger l'extension non empaquetée** → `dist-extension`. Ouvrez KEYGUARD depuis son icône et gardez l'onglet déverrouillé : la fenêtre de l'extension propose alors vos identifiants sur les sites enregistrés, au clic seulement.

Rotation réelle : ajoutez un compte avec l'adresse de votre instance, choisissez **Rotation → Automatique : Nextcloud**, puis **Tester la connexion**. Les comptes Nextcloud avec 2FA restent en procédure guidée. Essayez d'abord avec un compte sans importance.

## Synchronisation

```bash
npm run build
KEYGUARD_REGISTRATION_KEY='une longue clé au hasard' KEYGUARD_DATA=/var/lib/keyguard npm run server
```

Placez un proxy HTTPS devant (Caddy, nginx) et ouvrez KEYGUARD à cette adresse. *Paramètres → Appareils et synchronisation → Activer*, puis collez le code d'appairage sur les autres appareils. Sauvegardez le dossier de données.

Documentation : [architecture](docs/ARCHITECTURE.md), [sécurité et limites](docs/SECURITY.md), [écrire un connecteur](docs/CONNECTORS.md).
