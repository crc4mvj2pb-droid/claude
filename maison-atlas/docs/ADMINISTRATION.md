# Guide de l'administration

Adresse : `/admin`. La session dure 12 heures. Tout changement est visible sur le site immédiatement.

| Je veux… | Où |
| --- | --- |
| changer un prix ou un stock | Parfums et stocks > le parfum > Formats |
| retirer un format de la vente | même endroit, décocher « En vente » |
| modifier textes, notes ou photos d'un parfum | Parfums et stocks > le parfum > Fiche |
| ajouter une photo | Médiathèque, puis la choisir dans le champ image de la fiche ou de l'article |
| préparer et expédier | Commandes > la commande. L'email d'expédition part avec le numéro de suivi |
| rembourser | Commandes > la commande > Rembourser, puis recopier le numéro. Remboursement total ; pour un montant partiel, passer par Stripe |
| créer un code promo | Codes promo |
| changer un tarif ou un pays | Livraison |
| publier un article | Journal > Écrire un article. « Brouillon » reste invisible |
| écrire aux abonnés | Newsletter > Écrire une lettre, envoyer un test, puis envoyer |
| changer le slogan ou l'accueil | Page d'accueil |
| compléter mentions légales et CGV | Entreprise, puis Textes légaux |
| donner un accès | Équipe et activité. La personne crée d'abord un compte client |

**Stock.** Il est réservé dès qu'un client part payer, et rendu si le paiement n'aboutit pas. La correction manuelle s'applique par différence : une vente survenue pendant la saisie n'est pas perdue.

**Rôles.** *Service client* : commandes, clients, messages. *Éditorial* : parfums, contenus, Journal, newsletter. *Administration* : tout, dont les remboursements.

**Mise en forme des textes longs.** `## Intertitre`, `**gras**`, `*italique*`, `> citation`, `[lien](https://…)`, `![description](/media/…)`.

**Mot de passe perdu.** Lien « Mot de passe oublié » si les emails sont actifs, sinon relancer `npm run admin:create -- adresse`.
