-- Coffres synchronisés. `data` ne contient que des enregistrements déjà chiffrés et l'empreinte du jeton d'accès.
CREATE TABLE IF NOT EXISTS vaults (
  id UUID PRIMARY KEY,
  data TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
