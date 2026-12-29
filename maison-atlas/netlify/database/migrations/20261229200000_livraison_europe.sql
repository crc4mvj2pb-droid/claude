-- Livraison à 6,90 € dans toute l'Union européenne. Ne touche pas un tarif déjà modifié dans l'administration.
UPDATE shipping_rates SET price_cents = 690, countries = '["DE", "AT", "BE", "BG", "CY", "HR", "DK", "ES", "EE", "FI", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL", "PL", "PT", "CZ", "RO", "SK", "SI", "SE"]'::jsonb WHERE name = 'Livraison Europe' AND price_cents = 1490;
--> statement-breakpoint
-- Prix de vente confirmés : 95 € et 145 €.
INSERT INTO settings (key, value) VALUES ('shop', '{"pricesConfirmed": true}'::jsonb) ON CONFLICT (key) DO UPDATE SET value = settings.value || excluded.value;
