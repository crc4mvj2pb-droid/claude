# Écrire un connecteur

Un connecteur automatique n'est légitime que si le service offre une **API officielle** de changement de mot de passe et un moyen sûr de vérifier une connexion. Pas de robot sur formulaire, pas de contournement de 2FA ou de captcha. Sinon, le mode guidé s'applique.

```ts
import type { AutomaticConnector } from '../src/core/rotation/connector';

export const acme: AutomaticConnector = {
  id: 'acme', label: 'Acme', mode: 'automatic', simulated: false,
  async changePassword(ctx, current, next) {
    // 2xx                  -> { status: 'accepted' }   (jamais une réussite en soi)
    // refus explicite      -> { status: 'rejected', code: 'policy_rejected' }
    // étape humaine        -> { status: 'user_action', code: 'mfa_required' }
    // coupure, 5xx, doute  -> { status: 'unknown', code: 'network' }
  },
  async verify(ctx, password) {
    // vraie authentification : 'valid' | 'invalid' | 'unknown'
    // limite de débit, 5xx, 2FA avant réponse : 'unknown', jamais 'invalid'
  },
};
```

Ajoutez-le à `src/core/rotation/connectors/index.ts` et donnez son `id` au `connectorId` du compte.

Règles : respecter `ctx.signal`, ne rien journaliser, révoquer la session ouverte par `verify`, tester les cas « réponse perdue » (voir `tests/rotation.test.ts`).

Dans une page web, CORS empêche d'appeler la plupart des API : les connecteurs réels fonctionnent dans l'extension.

Si le service donne parfois la même réponse à un BON et à un mauvais mot de passe, déclarez `refusalIsProof: false`. Grafana le fait : après cinq erreurs, le bon mot de passe reçoit un 401 identique pendant cinq minutes.

## Exemples réels

Matrix et Grafana (`matrix.ts`, `grafana.ts`) : les réponses relevées sont en tête de chaque fichier. Matrix limite fortement les connexions (429) : l'issue est alors incertaine, et *Vérifier maintenant* la règle plus tard. Seuls les serveurs Matrix à connexion par mot de passe conviennent, pas ceux passés à une connexion par navigateur.

### Nextcloud

`src/core/rotation/connectors/nextcloud.ts`. Les réponses ont été relevées sur un vrai serveur avant d'écrire le code, et cela a compté : avec la 2FA, le bon mot de passe reçoit un 401 comme un mauvais, seul le message change ; après plusieurs erreurs, les réponses tardent 25 s puis deviennent des 429. Traiter ces cas comme « mot de passe refusé » aurait produit de fausses conclusions.

Pour rejouer le test : une instance jetable, puis `KEYGUARD_E2E_HOSTS="http://127.0.0.1/*" npm run build:extension` et `NEXTCLOUD_URL=… NEXTCLOUD_USER=… NEXTCLOUD_PASSWORD=… npm run e2e:extension` (de même avec `MATRIX_` et `GRAFANA_`). Reconstruisez ensuite l'extension sans cette variable.
