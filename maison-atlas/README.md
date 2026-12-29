# MAISON ATLAS

Site, boutique et administration de MAISON ATLAS : six parfums unisexes, six villes, six heures.

> **État.** Le site fonctionne de bout en bout. Il **n'encaisse pas** : aucun compte Stripe, aucun service d'email et aucune information d'entreprise ne sont configurés. Prix, stocks et tarifs de livraison sont provisoires. La liste complète est dans [docs/LANCEMENT.md](docs/LANCEMENT.md).

## Installer

Il faut Node 22 ou plus et une base PostgreSQL 14 ou plus.

```bash
npm install
cp .env.example .env.local        # renseigner au minimum DATABASE_URL
npm run db:migrate                # crée les tables
npm run db:seed                   # parfums, formats, livraison, articles (rejouable, n'écrase rien)
npm run admin:create -- vous@exemple.fr   # demande un mot de passe
npm run dev                       # http://localhost:3000, administration sur /admin
```

`npm run build` lit la base : elle doit être accessible et migrée au moment du build.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm run dev` / `build` / `start` | développement, build, serveur de production |
| `npm run typecheck` | vérification TypeScript |
| `npm test` | règles de prix, promotions, mots de passe, permissions |
| `npm run test:e2e` | 34 parcours dans un navigateur (voir ci-dessous) |
| `npm run db:generate` | crée une migration après modification de `src/db/schema.ts` |

**Tests de bout en bout.** Créer une base jetable dont le nom contient « test », la donner dans `TEST_DATABASE_URL`, lancer `npm run build` puis `npm run test:e2e`. La base est **vidée** à chaque lancement. Indiquer le navigateur avec `CHROMIUM_PATH` si besoin. Stripe et l'envoi d'emails y sont simulés : cela ne remplace pas les essais dans le mode test de Stripe.

## Variables d'environnement

Toutes sont décrites dans [.env.example](.env.example). Aucun secret ne doit être versionné.

## Architecture

| Dossier | Contenu |
| --- | --- |
| `src/app/(site)` | pages publiques, boutique, compte |
| `src/app/admin` | administration ; chaque page et chaque action vérifie elle-même la permission |
| `src/app/api` | webhook Stripe, tâche planifiée, état de santé |
| `src/actions` | actions serveur (panier, commande, compte, administration) |
| `src/lib` | règles métier : `orders.ts` (commandes, stock), `money.ts` (calculs), `worlds.ts` (direction artistique des six univers) |
| `src/components` | interface ; `stage.tsx` porte la transition du flacon, `turntable.tsx` et `viewer-scene.ts` la 3D |
| `studio/` | sources du flacon : modèle, rendus, étalonnage des photos |

Next.js, React, TypeScript, Tailwind, Motion, Three.js, PostgreSQL (Drizzle), Stripe.

Choix qui comptent :

- **Commande et stock.** Le stock est réservé dans la transaction qui crée la commande. Le webhook, la page de retour et la tâche planifiée passent tous par la même confirmation, sans effet double.
- **Paiements réels verrouillés.** Une clé `sk_live` est refusée tant que `APP_ENV` ne vaut pas `production` et que le dossier d'ouverture n'est pas complet dans l'administration.
- **Flacon.** Un seul modèle 3D produit les visuels, les 54 vues de la rotation et le modèle temps réel que l'on fait tourner sur les fiches.
- **Cookies.** Uniquement panier et connexion. Le bandeau n'apparaît que si une mesure d'audience est configurée, et rien ne se charge avant accord.

## Documentation

[Déploiement et préproduction](docs/DEPLOIEMENT.md) · [Paiement](docs/PAIEMENT.md) · [Guide de l'administration](docs/ADMINISTRATION.md) · [Liste avant lancement](docs/LANCEMENT.md) · [Studio 3D et images](docs/STUDIO.md)
