# Déploiement

Deux environnements séparés, chacun avec **sa base et ses clés** : préproduction, puis production.

## Netlify

La préproduction existe : projet `maison-atlas-q8ip`. `netlify.toml` règle la construction, l'adaptateur Next.js et la tâche planifiée.

1. **Base de données.** Netlify la crée seul, parce que `@netlify/database` est installé, et applique `netlify/database/migrations` à chaque mise en ligne. Ne jamais modifier une migration déjà appliquée : en ajouter une.
2. **Variables d'environnement** (tout changement demande une nouvelle mise en ligne) :

| Variable | Préproduction | Production |
| --- | --- | --- |
| `SITE_URL` | `https://….netlify.app` | `https://votre-domaine` |
| `APP_ENV` | `preview` | `production` |
| `DATABASE_POOL` | `2` | `2` |
| `CRON_SECRET` | chaîne aléatoire | une autre |
| `SETUP_CODE` | code d'au moins 20 caractères | un autre |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | mode test | mode réel |
| `SMTP_URL`, `EMAIL_FROM` | boîte de test | expéditeur vérifié |

   `DATABASE_URL` sert à utiliser une autre base PostgreSQL ; elle a priorité sur celle de Netlify.
3. **Premier administrateur.** Ouvrir `/installation`, saisir `SETUP_CODE`, choisir un email et un mot de passe. La page se ferme dès qu'un administrateur existe. Supprimer ensuite `SETUP_CODE`.
4. **Toute première mise en ligne.** Les tables sont créées après la construction des pages : lancer une seconde mise en ligne, ou appeler `/api/cron/reconcile?tout=1` avec `Authorization: Bearer CRON_SECRET`.

**Modifier le schéma.** `npm run db:generate`, puis copier le nouveau fichier SQL de `drizzle/` dans `netlify/database/migrations/` avec un préfixe horodaté plus récent que les précédents.

**Accès.** Le réglage de visibilité se trouve dans Netlify, Project configuration > Access & security. En préproduction, le bandeau « Préproduction » est visible, l'indexation est interdite et les clés Stripe réelles sont refusées. En production, le bandeau disparaît, mais les moteurs de recherche restent écartés tant que les informations obligatoires de l'entreprise ne sont pas complètes.

**Crédits.** La base et les mises en ligne consomment les crédits de l'équipe, partagés entre tous ses sites.

## Serveur classique

`npm ci && npm run db:migrate && npm run build && npm start` derrière un reverse proxy HTTPS qui **remplace** l'en-tête `X-Forwarded-For` (il sert à limiter les tentatives abusives). Appeler toutes les 15 minutes :

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://votre-domaine/api/cron/reconcile
```

## Emails

`SMTP_URL` accepte tout service SMTP : `smtps://utilisateur:motdepasse@serveur:465` (caractères spéciaux encodés). Configurer SPF, DKIM et DMARC sur le domaine. Chaque envoi est consigné dans Administration > Emails.

## Mises à jour et sauvegardes

- Sur Netlify, les migrations s'appliquent à chaque mise en ligne ; ailleurs, avec `npm run db:migrate`. Essayer d'abord en préproduction.
- Activer les sauvegardes automatiques de la base et **tester une restauration**. Les images ajoutées dans l'administration sont dans la base : elles sont sauvegardées avec elle.
