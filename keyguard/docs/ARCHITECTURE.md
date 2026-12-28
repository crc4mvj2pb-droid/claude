# Architecture

```
src/core/       TypeScript pur, compilé sans les types DOM (tsconfig.core.json)
  crypto/       clés, chiffrement, TOTP, aléa
  vault/        coffre transactionnel, garde anti-perte, comptes, sauvegarde
  rotation/     moteur, planificateur, contrat de connecteur
  security/     robustesse, analyse, sources de fuites
  sync/         moteur de synchronisation, fusion sans perte, transport
  import/       lecture des exports CSV
  demo/         services fictifs et données d'exemple
src/platform/   adaptateurs web : IndexedDB, passkey, presse-papiers, verrou d'onglet
src/extension/  fenêtre de l'extension et remplissage
server/         serveur de synchronisation sans dépendance
e2e/            parcours dans un vrai navigateur
src/app/        interface React ; session.ts pilote le cycle de vie
```

## Choix

- **TypeScript + React + Vite** : un seul code pour le web, puis Tauri (Windows, macOS), Capacitor (iOS, Android) et une extension.
- **Noyau sans DOM** : une extension ou une application native fournit un `StoragePort` et réutilise le reste. Le build échoue si le noyau touche à `window`.
- **WebCrypto** pour AES-GCM, HKDF, HMAC ; **hash-wasm** pour Argon2id, absent de WebCrypto.
- **Serveur facultatif et aveugle** : il range des enregistrements chiffrés et des numéros d'ordre, sans jamais arbitrer.
- **Le noyau émet des codes, pas des phrases** : traduisible, et aucun texte d'un service (qui pourrait répéter un secret) n'est journalisé.

## Rotation

1. Génération, 2. contrôle de robustesse, puis écriture chiffrée du candidat **à côté** de l'ancien.
3. Demande au service, précédée d'un marqueur durable « demande partie ».
4. Vérification : connexion avec le nouveau mot de passe, puis avec l'ancien si besoin.
5. à 7. Une seule transaction promeut le nouveau, retire (ou historise) l'ancien et archive l'opération.

L'enregistrement durable du candidat a donc lieu avant l'étape 3 ; l'étape 5 est sa promotion.

| Nouveau | Ancien | Réponse du service | Issue |
|---|---|---|---|
| valide | – | peu importe | réussite |
| refusé | valide | peu importe | échec |
| refusé ou inconnu | valide ou inconnu | refus explicite | échec |
| autre cas | | | **incertain** |
| – | – | 2FA exigée | action requise |

Après un échec ou un doute, le planning du compte est gelé jusqu'à une preuve ou une confirmation de l'utilisateur. Une fermeture en plein vol est détectée au déverrouillage et classée « incertaine ».

`vault/guard.ts` contrôle **chaque** écriture de compte : un secret ne peut disparaître que si l'identifiant principal résultant est confirmé. Un bug du moteur produirait une erreur, pas une perte.

Le planificateur ne tourne que coffre ouvert. C'est voulu : sans la clé, personne ne peut lire un mot de passe.

## Synchronisation

Chaque enregistrement est chiffré séparément et porte une version. Un appareil envoie ses changements en indiquant la version serveur sur laquelle il s'appuie ; si elle a bougé, le serveur refuse, l'appareil récupère, fusionne **chez lui**, et renvoie.

Fusion d'un compte (`sync/merge.ts`) :

- un seul appareil a changé : l'autre suit ; un secret retiré sans preuve passe dans l'historique ;
- les deux ont changé, et l'un a **prouvé** son mot de passe après tout ce que l'autre connaît : il l'emporte, le reste va dans l'historique ;
- sinon : les deux mots de passe sont gardés, marqués « Vérification en attente », et l'utilisateur tranche ;
- une modification l'emporte sur une suppression concurrente.

`tests/sync.test.ts` enchaîne au hasard rotations, pannes, mensonges du service, éditions et synchronisations sur trois appareils, puis vérifie que le mot de passe qui ouvre vraiment le compte est connu de tous. `KEYGUARD_SEEDS=60` augmente le nombre de tirages.

Changement de clé (`sync/rekey.ts`) : 1. la nouvelle clé est gardée, scellée par l'ancienne, avant tout envoi ; 2. le serveur remplace jeton, en-tête et enregistrements en une écriture, seulement si rien n'a bougé ; 3. réponse perdue : on demande au serveur quel jeton il reconnaît ; 4. l'appareil bascule en une écriture atomique. `tests/rekey.test.ts` coupe à chaque étape.

Avant une rotation programmée, l'appareil se synchronise ; si le serveur est injoignable, elle est reportée. Une rotation manuelle reste possible.

## Extension

La fenêtre de l'extension ne détient ni clé ni coffre. Elle interroge l'onglet KEYGUARD déverrouillé, qui ne répond qu'à elle. Fermer l'onglet verrouille.

## Surveillance des fuites

- `security/breach.ts` : sources. Chacune répond avec une donnée reçue, ou lève.
- `security/monitor.ts` : analyse. Trois passes indépendantes ; ce qui a échoué reste « non vérifié », le dernier succès garde sa date.
- `security/exposure.ts` : fonction pure qui déduit le niveau.

| Niveau | Condition |
|---|---|
| Compromised | mot de passe présent dans Pwned Passwords, ou adresse confirmée dans une fuite du site de ce compte |
| Warning | faible, réutilisé, ou site touché sans confirmation pour ce compte |
| Safe | mot de passe comparé, rien trouvé |
| Non analysé | mot de passe actuel jamais comparé |

Une fuite n'est classée comme passée que si KEYGUARD a **constaté** un changement de mot de passe plus d'un mois après elle, ou si l'utilisateur l'atteste. La date d'ajout au coffre ne prouve rien.
