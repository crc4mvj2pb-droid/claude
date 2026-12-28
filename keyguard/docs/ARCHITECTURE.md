# Architecture

```
src/core/       TypeScript pur, compilé sans les types DOM (tsconfig.core.json)
  crypto/       clés, chiffrement, TOTP, aléa
  vault/        coffre transactionnel, garde anti-perte, comptes, sauvegarde
  rotation/     moteur, planificateur, contrat de connecteur
  security/     robustesse, analyse, sources de fuites
  demo/         services fictifs et données d'exemple
src/platform/   adaptateurs web : IndexedDB, passkey, presse-papiers, verrou d'onglet
src/app/        interface React ; session.ts pilote le cycle de vie
```

## Choix

- **TypeScript + React + Vite** : un seul code pour le web, puis Tauri (Windows, macOS), Capacitor (iOS, Android) et une extension.
- **Noyau sans DOM** : une extension ou une application native fournit un `StoragePort` et réutilise le reste. Le build échoue si le noyau touche à `window`.
- **WebCrypto** pour AES-GCM, HKDF, HMAC ; **hash-wasm** pour Argon2id, absent de WebCrypto.
- **Pas de serveur** : rien à pirater à distance dans ce prototype, et aucune promesse de synchronisation.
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

## Vers la synchronisation

Chaque enregistrement est chiffré séparément, avec identifiant et compteur de version. Il manque : transport, authentification des appareils, pierres tombales, et une fusion qui garde **toutes** les versions d'un mot de passe en conflit.
