-- Livraison offerte dès 150 € en France et en Belgique. Ne touche pas un tarif déjà modifié dans l'administration.
UPDATE shipping_rates SET name = 'Livraison France et Belgique', countries = '["FR", "BE"]'::jsonb WHERE name = 'Livraison France' AND countries = '["FR"]'::jsonb AND price_cents = 690 AND free_from_cents = 15000;
--> statement-breakpoint
UPDATE shipping_rates SET countries = countries - 'BE' WHERE name = 'Livraison Europe' AND EXISTS (SELECT 1 FROM shipping_rates f WHERE f.name = 'Livraison France et Belgique' AND f.countries ? 'BE');
