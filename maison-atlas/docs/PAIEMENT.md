# Paiement Stripe

Le client paie sur la page hébergée par Stripe. Aucune donnée de carte ne passe par le site.

## 1. Mode test (obligatoire)

1. Créer un compte Stripe, rester en mode test, copier `sk_test_…` dans `STRIPE_SECRET_KEY`.
2. Développeurs > Webhooks > ajouter `https://votre-préproduction/api/stripe/webhook` avec ces événements :
   `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `charge.refunded`.
3. Copier `whsec_…` dans `STRIPE_WEBHOOK_SECRET` et redéployer. En local : `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

## 2. Essais à faire

- [ ] `4242 4242 4242 4242` : commande « Payée », email reçu, stock diminué, panier vidé
- [ ] `4000 0025 0000 3155` : authentification 3D Secure
- [ ] `4000 0000 0000 9995` : refus, rien n'est débité, nouvel essai possible
- [ ] Retour en arrière depuis Stripe : panier intact
- [ ] Code promo et livraison : même total sur le site et chez Stripe
- [ ] Commande abandonnée : stock rendu au bout de 40 minutes environ
- [ ] Remboursement depuis l'administration : visible chez Stripe, email reçu
- [ ] Remboursement depuis Stripe : la commande passe à « Remboursée »

Ces parcours ont été vérifiés contre un **serveur Stripe simulé**. Ils n'ont pas encore été joués avec Stripe lui-même.

## 3. Paiements réels

Activer le compte Stripe, créer un webhook **réel**, puis en production seulement : `sk_live_…`, le nouveau `whsec_…` et `APP_ENV=production`. Compléter Administration > Entreprise et Ouverture de la boutique. Faire un achat réel, le vérifier et le rembourser avant d'annoncer l'ouverture.

Pour tout arrêter : décocher « Ouvrir la boutique aux paiements réels ». Effet immédiat.
