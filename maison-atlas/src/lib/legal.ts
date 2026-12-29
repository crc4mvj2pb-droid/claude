import type { SettingsMap } from "./settings-shape";
import { COMPANY_FIELDS } from "./settings-shape";
/** Trames de départ, à faire valider par un professionnel du droit. Modifiables dans Administration > Textes légaux. */
export const LEGAL: Record<string, { title: string; body: string }> = {
  "mentions-legales": { title: "Mentions légales", body: `## Éditeur du site

{{legalName}}, {{legalForm}}.
Siège : {{address}}.
Immatriculation : {{registration}}. TVA : {{vatNumber}}.
Direction de la publication : {{director}}.
Contact : {{email}}, {{phone}}.

## Hébergement

{{host}}

## Produits cosmétiques

Personne responsable au sens du règlement (CE) n° 1223/2009 : {{cosmeticsPerson}}.

## Propriété intellectuelle

La marque, les textes, les rendus du flacon et l'identité visuelle sont protégés. Les photographies de villes et de matières sont utilisées sous licence : voir les [crédits photographiques](/credits).` },
  cgv: { title: "Conditions générales de vente", body: `## 1. Objet

Ces conditions régissent les ventes de parfums conclues sur ce site entre {{legalName}} et toute personne consommatrice livrée dans les pays proposés au moment de la commande.

## 2. Produits

Les caractéristiques essentielles de chaque parfum figurent sur sa fiche. Les flacons présentés sont des images de synthèse ; de légères différences avec le produit livré sont possibles.

## 3. Prix

Les prix sont indiqués en euros, toutes taxes comprises, hors frais de livraison. Les frais de livraison sont affichés avant la validation de la commande.

## 4. Commande

La commande est ferme après acceptation du paiement. Un email de confirmation est adressé à l'acheteur.

## 5. Paiement

Le paiement s'effectue par carte bancaire via Stripe. Le montant est débité à la commande.

## 6. Livraison

Les zones, tarifs et délais sont précisés dans la [politique de livraison](/livraison). À défaut de délai indiqué, la livraison intervient au plus tard trente jours après la commande.

## 7. Droit de rétractation

L'acheteur dispose de quatorze jours à compter de la réception pour se rétracter, sans motif, depuis la [page de rétractation](/retractation) ou par tout autre moyen, dans les conditions de la [politique de retour](/retours). Conformément à l'article L221-28 du Code de la consommation, ce droit peut être exclu pour les biens descellés après la livraison et ne pouvant être renvoyés pour des raisons d'hygiène ou de protection de la santé.

## 8. Garanties légales

Les produits bénéficient de la garantie légale de conformité (articles L217-3 et suivants du Code de la consommation) et de la garantie des vices cachés (articles 1641 et suivants du Code civil).

## 9. Réclamations et médiation

Service client : {{email}}, {{phone}}. En l'absence d'accord, l'acheteur peut saisir gratuitement le médiateur : {{mediator}}.

## 10. Droit applicable

Le droit français s'applique, sans priver l'acheteur des dispositions protectrices impératives de son pays de résidence.` },
  confidentialite: { title: "Politique de confidentialité", body: `Responsable du traitement : {{legalName}}, {{address}}. Pour toute question : {{dpo}}.

## Ce que nous collectons, et pourquoi

- **Commandes** : nom, adresse, email, téléphone facultatif, contenu de la commande. Base : exécution du contrat. Conservation : dix ans pour les pièces comptables.
- **Compte client** : nom, email, mot de passe chiffré de façon irréversible. Base : contrat. Conservation : jusqu'à la suppression du compte.
- **Lettre d'information** : email. Base : consentement, confirmé par un second email. Conservation : jusqu'à la désinscription.
- **Formulaire de contact** : nom, email, message. Base : intérêt légitime à vous répondre. Conservation : <span class="missing">À COMPLÉTER : durée</span>.
- **Sécurité** : empreinte de l'adresse IP, pour limiter les tentatives abusives. Base : intérêt légitime.

## Qui y a accès

Notre équipe, selon ses fonctions, et nos prestataires : Stripe (paiement), l'hébergeur ({{host}}), <span class="missing">À COMPLÉTER : prestataire d'envoi d'emails et transporteur</span>. Nous ne vendons aucune donnée.

## Cookies

Le site dépose des cookies strictement nécessaires : panier (60 jours) et connexion (30 jours au plus). Votre choix sur la mesure d'audience est conservé six mois dans votre navigateur. Aucun outil de mesure ou de publicité n'est chargé sans votre accord.

## Vos droits

Vous pouvez accéder à vos données, les corriger, les effacer, en limiter l'usage, vous y opposer et les récupérer. Depuis votre [compte](/compte), le téléchargement et la suppression sont immédiats. Sinon, écrivez à {{dpo}}. Vous pouvez aussi saisir la CNIL (www.cnil.fr).` },
  livraison: { title: "Livraison", body: `{{shipping}}

## Suivi

Un email vous prévient au départ du colis, avec le numéro de suivi lorsqu'il existe.

## Colis abîmé ou perdu

Écrivez-nous à {{email}} dès que possible, avec votre numéro de commande et une photo si le colis est endommagé. Nous nous occupons du reste.

## Transport des parfums

Un parfum contient de l'alcool et relève de règles de transport particulières. Certaines destinations ne sont donc pas desservies.` },
  retours: { title: "Retours", body: `Vous avez quatorze jours après réception pour changer d'avis.

## Comment faire

Remplissez la [déclaration de rétractation en ligne](/retractation), ou écrivez-nous à {{email}} avec votre numéro de commande. Renvoyez ensuite le colis dans les quatorze jours suivants à : {{returnAddress}}.

## Flacon descellé

Pour des raisons d'hygiène, un parfum dont l'emballage scellé a été ouvert peut ne pas être repris. <span class="missing">À COMPLÉTER : politique commerciale, par exemple un échantillon joint pour essayer sans ouvrir</span>

## Remboursement

Nous remboursons le prix et la livraison standard sur le moyen de paiement utilisé, au plus tard quatorze jours après votre demande, une fois le colis reçu ou sa preuve d'envoi transmise. Frais de retour : <span class="missing">À COMPLÉTER : à la charge de qui</span>.

## Modèle de formulaire de rétractation

> À l'attention de {{legalName}}, {{returnAddress}}, {{email}} : je vous notifie ma rétractation du contrat portant sur la commande n° …, reçue le …. Nom, adresse, date, signature si envoi papier.` },
};
export function fillLegal(body: string, s: SettingsMap, shipping: string) {
  return body.replace("{{shipping}}", shipping).replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
    const f = COMPANY_FIELDS.find((x) => x.key === k); if (!f) return "";
    const v = s.company[f.key].trim() || (k === "dpo" ? s.company.email.trim() : "");
    return v ? v.replace(/[<>&]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\n/g, ", ") : `<span class="missing">À COMPLÉTER : ${f.label}</span>`;
  });
}
