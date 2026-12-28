# Sécurité et limites

Prototype **non audité**.

## En place

- **Clés** : mot de passe maître → Argon2id (64 Mio, 3 passes) → HKDF → déballe une clé de coffre aléatoire de 256 bits. Le code de récupération (160 bits) et la passkey la déballent aussi.
- **Au repos** : AES-256-GCM par enregistrement, IV aléatoire. Coffre, collection, identifiant et version sont authentifiés : un enregistrement déplacé ou altéré est refusé.
- **En mémoire** : clé de session non extractible, oubliée au verrouillage ou après inactivité.
- **Journaux** : opérations, événements et notifications sans secret, vérifié par test.
- **Réseau** : une seule destination, `api.pwnedpasswords.com`, en HTTPS, sur action de l'utilisateur, avec 5 caractères de SHA-1. La CSP bloque le reste et tout script distant.
- **Aucun secret dans le code** : ceux de la démo sont tirés au lancement.

## Limites à connaître

- **Métadonnées visibles** sans la clé : nombre d'enregistrements, type, identifiant aléatoire, dates de modification, paramètres de dérivation, dates d'essais échoués, existence d'une passkey.
- **2FA à l'ouverture** : barrière d'interface. Qui copie la base et connaît le mot de passe maître n'en a pas besoin. Même remarque pour le délai après plusieurs essais. Le code de récupération contourne la 2FA, par conception.
- **Appareil compromis** : logiciel espion, extension malveillante ou XSS dans un coffre ouvert peuvent tout lire. JavaScript ne permet pas d'effacer une chaîne de la mémoire avec certitude.
- **Hébergement web** : le serveur qui livre l'application pourrait livrer une version piégée. Des applications signées sont la vraie réponse. `frame-ancestors` et `nosniff` exigent des en-têtes HTTP ; seul `npm run preview` les pose ici.
- **Retour en arrière** : remplacer toute la base par une ancienne copie n'est pas détecté.
- **Changer le mot de passe maître** ne change pas la clé de coffre : une ancienne sauvegarde s'ouvre toujours avec l'ancien.
- **Presse-papiers** : effacement au mieux, un historique système peut garder la valeur.
- **Navigateur** : effacer les données du site détruit le coffre. Exportez une sauvegarde.
- **Appareils** : la liste est informative ; retirer un appareil ne révoque rien.
- **Confirmation humaine** : en mode guidé, KEYGUARD croit l'utilisateur, et l'affiche comme tel.

## Avant une mise en production

Audit cryptographique et test d'intrusion indépendants, applications signées, publication reproductible, programme de signalement de failles, analyse RGPD.
