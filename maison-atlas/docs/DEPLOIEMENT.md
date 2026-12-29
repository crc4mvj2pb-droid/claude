# Déploiement

Deux environnements séparés, chacun avec **sa base et ses clés** : préproduction, puis production.

## Netlify

1. Créer une base PostgreSQL (Neon, Supabase…), en Europe pour les données clients. Prendre l'adresse « pooled ».
2. Créer un site depuis le dépôt, avec **Base directory = `maison-atlas`**. `netlify.toml` fait le reste : migrations, build, tâche planifiée toutes les 15 minutes.
3. Renseigner les variables d'environnement :

| Variable | Préproduction | Production |
| --- | --- | --- |
| `DATABASE_URL` | base de préproduction | base de production |
| `DATABASE_POOL` | `2` | `2` |
| `SITE_URL` | `https://….netlify.app` | `https://votre-domaine` |
| `APP_ENV` | `preview` | `production` |
| `STRIPE_SECRET_KEY` | `sk_test_…` | `sk_live_…` |
| `STRIPE_WEBHOOK_SECRET` | secret du point de test | secret du point réel |
| `SMTP_URL`, `EMAIL_FROM` | boîte de test | expéditeur vérifié |
| `CRON_SECRET` | chaîne aléatoire | une autre chaîne aléatoire |

4. **Avant le premier build**, initialiser la base depuis un poste : `DATABASE_URL=… npm run db:migrate && DATABASE_URL=… npm run db:seed`, puis `DATABASE_URL=… npm run admin:create -- vous@exemple.fr`.
5. Lancer le déploiement et vérifier `/api/health`.

En préproduction, le bandeau « Préproduction » est visible, l'indexation est interdite et les clés Stripe réelles sont refusées.

La configuration Netlify suit leur documentation, mais ce projet n'y a pas encore été déployé : prévoir un premier essai en préproduction.

## Serveur classique

`npm ci && npm run db:migrate && npm run build && npm start` derrière un reverse proxy HTTPS qui **remplace** l'en-tête `X-Forwarded-For` (il sert à limiter les tentatives abusives). Appeler toutes les 15 minutes :

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://votre-domaine/api/cron/reconcile
```

## Emails

`SMTP_URL` accepte tout service SMTP : `smtps://utilisateur:motdepasse@serveur:465` (caractères spéciaux encodés). Configurer SPF, DKIM et DMARC sur le domaine. Chaque envoi est consigné dans Administration > Emails.

## Mises à jour et sauvegardes

- Les migrations s'appliquent à chaque build. Essayer d'abord en préproduction.
- Activer les sauvegardes automatiques de la base et **tester une restauration**. Les images ajoutées dans l'administration sont dans la base : elles sont sauvegardées avec elle.
