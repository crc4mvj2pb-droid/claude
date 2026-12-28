# KEYGUARD

Prototype de gestionnaire de mots de passe avec rotation automatique. Principe directeur : **une rotation incertaine ne peut jamais faire perdre un accès.**

> Prototype non audité. N'y stockez pas vos mots de passe importants.

```bash
npm ci
npm run dev            # développement
npm test               # noyau : crypto, coffre, rotation, planificateur
npm run build          # vérification des types + build de production (dist/)
npm run preview        # sert dist/ avec CSP et en-têtes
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
| Rotation **automatique** d'un compte | **Simulée** : seuls les services fictifs de la démo ont un connecteur |
| Rotation des vrais sites | **Guidée** : KEYGUARD prépare, vous changez sur le site, vous confirmez |
| Historique antérieur au lancement de la démo | Données d'exemple, étiquetées |
| Synchronisation cloud, extension, applications natives | Absentes, architecture prévue |

## Essayer les trois scénarios

Dans la démo, *Automatic Rotation* → **Lancer**. Le comportement du service fictif se choisit avant le lancement.

1. **Réussite** : Tandem RH.
2. **Incertain** : Pixelane tombe en panne après avoir appliqué le changement. Attendez 12 s puis *Vérifier maintenant*.
3. **Échec** : Cinéroute répond « accepté » sans rien changer ; KEYGUARD le détecte.

Courrielo arrive à échéance deux minutes après l'ouverture : le planificateur le lance seul.

Documentation : [architecture](docs/ARCHITECTURE.md), [sécurité et limites](docs/SECURITY.md), [écrire un connecteur](docs/CONNECTORS.md).
