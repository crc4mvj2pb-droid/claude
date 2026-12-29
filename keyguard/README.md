# KEYGUARD

Gestionnaire de mots de passe avec rotation automatique. Principe directeur : **une rotation incertaine ne peut jamais faire perdre un accès.**

> Version 1.0. Aucun audit de sécurité indépendant n'a encore eu lieu : n'y stockez pas vos mots de passe importants.

```bash
npm ci
npm run dev            # développement
npm test               # noyau : crypto, coffre, rotation, planificateur
npm run build          # vérification des types + build de production (dist/)
npm run server         # sert dist/ + synchronisation, sur http://127.0.0.1:8787
npm run build:extension  # extension Chrome/Edge dans dist-extension/
npm run e2e            # parcours complets dans Chromium (Playwright requis, après build)
npm run build:single   # un seul fichier HTML, pour partager la démo
npm run package        # release/ : site et extension en .zip, avec empreintes
npm run release:check  # dit ce qui manque avant une mise en ligne
```

**Mettre en ligne : [docs/PUBLICATION.md](docs/PUBLICATION.md).**

Au premier lancement : **Explorer la démo** (13 comptes fictifs, en mémoire) ou **Créer mon coffre** (chiffré, conservé dans ce navigateur).

## Réel, simulé, absent

| | État |
|---|---|
| Coffre chiffré, mot de passe maître, code de récupération, sauvegarde | Réel |
| Générateur, analyse de robustesse, détection des réutilisations | Réel, local |
| Biométrie (WebAuthn PRF), 2FA à l'ouverture (TOTP) | Réel, coffre personnel seulement |
| Moteur de rotation, planificateur, reprise après coupure | Réel |
| Rotation automatique **Nextcloud** | **Réelle**, dans l'extension : API officielle, vérifiée contre un serveur Nextcloud 31.0.5 |
| Rotation automatique **Matrix** et **Grafana** | **Réelle**, dans l'extension : vérifiée contre Synapse 1.167.1 et Grafana 11.4.0 |
| Rotation automatique des comptes de la démo | **Simulée** : services fictifs |
| Rotation des autres sites | **Guidée** : KEYGUARD prépare, vous changez sur le site, vous confirmez. L'extension remplit le formulaire de changement, sans jamais le valider |
| Synchronisation entre appareils | Réelle, chiffrée de bout en bout, avec votre propre serveur ou sur Netlify |
| Exclusion d'un appareil perdu (nouvelle clé de coffre) | Réelle, testée avec coupures réseau, fermeture et panne d'écriture |
| Extension : remplissage au clic | Réel, testé dans Chromium ; non publiée sur les boutiques |
| Surveillance des fuites : mots de passe et sites | Réelle, sans clé, par Have I Been Pwned |
| Surveillance des fuites : adresses e-mail | Réelle, testée avec les adresses de test de HIBP, avec une clé d'API Have I Been Pwned (payante chez eux) |
| Import CSV (Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, LastPass) | Réel, testé sur des fichiers construits d'après ces formats |
| Historique antérieur au lancement de la démo | Données d'exemple, étiquetées |
| Codes 2FA des comptes (TOTP) | Réel, vérifié avec les valeurs de la RFC 6238 ; Steam et codes à compteur refusés |
| Application installable, utilisable hors ligne | Réelle, testée dans Chromium serveur arrêté ; pas encore essayée sur un vrai téléphone |
| Page d'accueil en 3D | Captures de la vraie démo (`npm run capture`), comptes fictifs ; le banc d'essai est une version simplifiée de la rotation |
| Recherche rapide (Ctrl ou ⌘ + K) | Réelle : comptes, pages, actions, au clavier |
| Safari et Firefox | Parcours essentiel testé à chaque envoi dans WebKit et Firefox (`npm run e2e:browsers`) ; pas sur un vrai iPhone |
| Accessibilité | Règles automatiques WCAG 2.2 AA sur tous les écrans, sombre et clair ; pas encore d'essai par des personnes concernées |
| Applications natives (Windows, macOS, iOS, Android) | Absentes, architecture prévue |

## Essayer les trois scénarios

Dans la démo, *Automatic Rotation* → **Lancer**. Le comportement du service fictif se choisit avant le lancement.

1. **Réussite** : Tandem RH.
2. **Incertain** : Pixelane tombe en panne après avoir appliqué le changement. Attendez 12 s puis *Vérifier maintenant*.
3. **Échec** : Cinéroute répond « accepté » sans rien changer ; KEYGUARD le détecte.

Courrielo arrive à échéance deux minutes après l'ouverture : le planificateur le lance seul.

## Extension

`npm run build:extension`, puis `chrome://extensions` → mode développeur → **Charger l'extension non empaquetée** → `dist-extension`. Ouvrez KEYGUARD depuis son icône et gardez l'onglet déverrouillé : la fenêtre de l'extension propose alors vos identifiants sur les sites enregistrés, au clic seulement.

Rotation réelle : ajoutez un compte avec l'adresse de votre instance, choisissez **Rotation → Automatique**, puis **Tester la connexion**. Pour Matrix, indiquez l'adresse du serveur, pas celle d'Element. Les comptes Nextcloud avec 2FA restent en procédure guidée. Essayez d'abord avec un compte sans importance.

Autres sites : **Renouveler maintenant** prépare le mot de passe. Sur la page de changement du site, cliquez sur l'icône KEYGUARD puis **Remplir le changement**, relisez et validez vous-même. **Tester le nouveau** remplit ensuite la page de connexion. **Remplir le code 2FA** sert à l'étape suivante. Si KEYGUARD n'est pas sûr du rôle d'un champ, ou si le site limite la longueur, il ne remplit rien et le dit.

## Synchronisation

Le plus simple est `docker compose up -d`, HTTPS compris ([mode d'emploi](docs/PUBLICATION.md)). Sans Docker :

```bash
npm run build
KEYGUARD_REGISTRATION_KEY="$(openssl rand -base64 24)" KEYGUARD_DATA=/var/lib/keyguard npm run server
```

Notez la clé : elle est demandée pour créer un coffre. Placez un proxy HTTPS devant (Caddy, nginx) et ouvrez KEYGUARD à cette adresse. *Paramètres → Appareils et synchronisation → Activer*, puis collez le code d'appairage sur les autres appareils. Sauvegardez le dossier de données.

Appareil perdu : *Paramètres → Appareil perdu ou volé → Exclure* depuis un appareil gardé, puis *Relier de nouveau* sur les autres. Le serveur doit être en version 0.4 : mettez-le à jour avant les appareils.

## Installer sur téléphone ou ordinateur

Ouvrez l'adresse de votre serveur en HTTPS, puis *Installer l'application* (Chrome, Edge) ou *Partager → Sur l'écran d'accueil* (Safari). KEYGUARD s'ouvre ensuite sans réseau ; les changements partent au retour de la connexion. Le remplissage des sites et la rotation automatique demandent toujours l'extension, sur ordinateur.

## Surveillance des fuites

*Security Center → Fuites → Analyser maintenant.* Mots de passe et sites sont vérifiés sans rien configurer. *Paramètres → Surveillance des fuites* règle l'analyse automatique, désactivée par défaut.

Vérifier les adresses e-mail demande une [clé d'API](https://haveibeenpwned.com/API/Key), à placer selon l'usage :

- **extension** : dans *Paramètres*, elle est chiffrée dans le coffre ;
- **web** : sur votre serveur, `KEYGUARD_HIBP_KEY=… npm run server`, avec la synchronisation activée. Une page web ne peut pas interroger cette API directement. Préférez un fichier d'environnement lisible par le seul service.

« Add to next rotation » place le compte à la date de la prochaine rotation déjà prévue, dans 7 jours au plus, ou le lendemain sans planning. Ce jour-là, le moteur habituel agit, avec ses sauvegardes et ses vérifications. L'analyse elle-même ne lance jamais de rotation.

Mettez à jour le serveur avant les appareils : une version 0.2 refuse le nouveau type d'enregistrement.

Documentation : [architecture](docs/ARCHITECTURE.md), [sécurité et limites](docs/SECURITY.md), [écrire un connecteur](docs/CONNECTORS.md).
