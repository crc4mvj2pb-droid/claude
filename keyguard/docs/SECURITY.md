# Sécurité et limites

Version 1.0, **non auditée** par un tiers.

## En place

- **Clés** : mot de passe maître → Argon2id (64 Mio, 3 passes) → HKDF → déballe une clé de coffre aléatoire de 256 bits. Le code de récupération (160 bits) et la passkey la déballent aussi.
- **Au repos** : AES-256-GCM par enregistrement, IV aléatoire. Coffre, collection, identifiant et version sont authentifiés : un enregistrement déplacé ou altéré est refusé.
- **En mémoire** : clé de session non extractible, oubliée au verrouillage ou après inactivité.
- **Journaux** : opérations, événements et notifications sans secret, vérifié par test.
- **Réseau (web)** : `api.pwnedpasswords.com` (5 caractères de SHA-1), `haveibeenpwned.com` (catalogue public, sans paramètre), à la demande ou selon le rythme choisi, et le serveur qui livre la page, si la synchronisation est active. La CSP bloque le reste.
- **Réseau (extension)** : en plus, les adresses que vous autorisez une à une. HTTPS exigé, redirections refusées pour que le mot de passe ne parte pas ailleurs.
- **Synchronisation** : jeton aléatoire de 256 bits, dont le serveur ne garde que l'empreinte. En-tête scellé par la clé de coffre : un serveur malveillant ne peut pas en imposer un faux à un appareil déjà relié. Un serveur qui recule est détecté.
- **Appareil perdu** : nouvelle clé de coffre, tout est rechiffré et le jeton du serveur change, en une seule écriture de chaque côté. La clé en attente est gardée scellée jusqu'à ce que le serveur dise laquelle il a retenue. Nouveau code de récupération.
- **Changements d'accès** : un seul à la fois (mot de passe maître, code, passkey, clé). Refusés tant que l'issue d'un changement de clé est inconnue. `tests/keys.test.ts`.
- **Hors ligne** : seuls les fichiers de l'application sont mis en cache, jamais une réponse du serveur. La page vient du réseau dès qu'il répond, pour ne pas retarder une correction.
- **Remplissage** : au clic, hôte exact, adresse revérifiée dans la page au moment de remplir. Ni sous-domaine, ni domaine ressemblant.
- **Adresses e-mail** : vérifiées seulement après accord. Si l'abonnement HIBP le permet, 6 caractères de SHA-1 partent ; sinon l'adresse complète. Clé d'API chiffrée dans le coffre (extension) ou gardée par le serveur (web), jamais envoyée au navigateur.
- **Injection de code** : la CSP n'accepte ni script ni style en ligne, et Trusted Types interdit de transformer un texte en code. La page est isolée des autres sites (COOP, COEP, CORP) et refuse d'être affichée dans un cadre. `e2e/security.mjs` rejoue ces attaques.
- **Verrouillage** : contrôlé avant de prendre en compte un geste, donc une veille ne le contourne pas. En attente du code 2FA, le coffre est refermé après trois minutes.
- **Version en ligne** : `npm run verify:live` compare chaque fichier servi à celui construit depuis le code source.
- **Aucun secret dans le code** : ceux de la démo sont tirés au lancement.

## Limites à connaître

- **Métadonnées visibles** sans la clé : nombre d'enregistrements, type, identifiant aléatoire, dates de modification, paramètres de dérivation, dates d'essais échoués, existence d'une passkey.
- **2FA à l'ouverture** : barrière d'interface. Qui copie la base et connaît le mot de passe maître n'en a pas besoin. Même remarque pour le délai après plusieurs essais. Le code de récupération contourne la 2FA, par conception.
- **Appareil compromis** : logiciel espion, extension malveillante ou XSS dans un coffre ouvert peuvent tout lire. JavaScript ne permet pas d'effacer une chaîne de la mémoire avec certitude.
- **Hébergement web** : le serveur qui livre l'application pourrait livrer une version piégée. Des applications signées sont la vraie réponse. `frame-ancestors` et `nosniff` exigent des en-têtes HTTP ; le serveur fourni les pose, et `dist/_headers` les donne à Netlify et Cloudflare Pages.
- **Scripts ajoutés par l'hébergeur** : Netlify, en offre gratuite, insère le sien dans la page. `dist/_headers` n'autorise que le dossier `assets/` de KEYGUARD, donc le navigateur le bloque. Cette protection dépend de `url` dans `site.config.json`.
- **Serveur de synchronisation** : il voit le nombre, la taille et les dates des changements, et votre adresse IP. Il peut refuser de servir ou cacher des mises à jour récentes. Pas de limite de débit intégrée : à confier au proxy.
- **Synchronisation sur Netlify** : mêmes règles, coffres dans une base Postgres gérée par Netlify, aux États-Unis. Netlify peut en voir la taille et les dates, pas le contenu. Une ancienne version chiffrée peut subsister dans ses sauvegardes, même après un changement de clé.
- **Relais des adresses** : avec `KEYGUARD_HIBP_KEY`, ce serveur voit passer les adresses vérifiées, ou leur préfixe d'empreinte. Il ne les note pas, mais c'est une exception à « il ne reçoit rien de lisible ».
- **Surveillance des fuites** : une seule source, limitée aux fuites publiques. « Safe » veut dire « rien trouvé », pas « sûr ». Les fuites sensibles et les adresses retirées à la demande de leur propriétaire ne sont pas visibles. HIBP voit l'adresse IP et l'heure des requêtes.
- **Code d'appairage** : il permet de lire la copie chiffrée et de l'effacer du serveur. Qui le détient peut aussi remplacer cette copie : les appareils reliés gardent alors la leur, mais ne se synchronisent plus.
- **Appareil exclu** : il garde la copie chiffrée qu'il avait. Si elle a pu être ouverte, seuls de nouveaux mots de passe protègent les comptes. Les anciennes sauvegardes s'ouvrent toujours avec l'ancien code. L'exclusion vise tous les autres appareils : ceux que l'on garde sont à relier.
- **Formulaire de changement** : reconnu d'après ses champs. KEYGUARD ne valide jamais et ne sait pas si le site a accepté : la confirmation reste humaine.
- **Codes 2FA dans le coffre** : pratique, mais les deux facteurs sont alors au même endroit. Qui ouvre le coffre a les deux. Une clé remplacée reste visible jusqu'à ce que vous l'effaciez.
- **Page déjà compromise** : un identifiant rempli dans une page piégée est lisible par elle.
- **Import CSV** : le fichier exporté est en clair, KEYGUARD ne peut pas l'effacer.
- **Retour en arrière** : remplacer toute la base par une ancienne copie n'est pas détecté.
- **Changer le mot de passe maître** ne change pas la clé de coffre : une ancienne sauvegarde s'ouvre toujours avec l'ancien. *Exclure un appareil* la change.
- **Presse-papiers** : effacement au mieux, un historique système peut garder la valeur.
- **Safari et iPhone** : un site resté sept jours sans visite peut perdre ses données, coffre compris. L'application ajoutée à l'écran d'accueil n'est pas concernée.
- **Navigateur** : effacer les données du site détruit le coffre. KEYGUARD demande au navigateur de protéger ce stockage ; il peut refuser (*Paramètres → Protection du stockage*). Exportez une sauvegarde.
- **Appareils** : la liste est informative ; « Retirer de la liste » ne révoque rien, « Exclure » si.
- **Confirmation humaine** : en mode guidé, KEYGUARD croit l'utilisateur, et l'affiche comme tel.

## Signaler une faille

Par la page [contact](https://keyguard-coffre.netlify.app/contact.html) ou l'adresse `publisher.contact` de `site.config.json`. `/.well-known/security.txt` indique les moyens disponibles.

## Avant de le conseiller pour des mots de passe importants

Audit cryptographique et test d'intrusion indépendants, applications signées, analyse RGPD.
