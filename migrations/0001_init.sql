-- Ledenlijst: wie mag inloggen. Wordt vervangen met scripts/importeer-leden.js.
CREATE TABLE leden (
  email TEXT PRIMARY KEY,
  naam  TEXT NOT NULL
);

-- Inloglinks en sessies; de tokens staan er alleen als SHA-256-hash in.
CREATE TABLE inloglinks (
  hash     TEXT PRIMARY KEY,
  email    TEXT NOT NULL,
  verloopt INTEGER NOT NULL
);
CREATE TABLE sessies (
  hash     TEXT PRIMARY KEY,
  email    TEXT NOT NULL,
  verloopt INTEGER NOT NULL
);

-- Eén pakket per lid per seizoen.
CREATE TABLE inschrijvingen (
  seizoen    INTEGER NOT NULL,
  email      TEXT NOT NULL,
  naam       TEXT NOT NULL,
  pakket     TEXT NOT NULL,
  aangemaakt TEXT NOT NULL,
  PRIMARY KEY (seizoen, email)
);

-- Eén lid per dienst: de datum is de sleutel.
CREATE TABLE diensten (
  datum   TEXT PRIMARY KEY,
  seizoen INTEGER NOT NULL,
  email   TEXT NOT NULL
);
CREATE INDEX diensten_email ON diensten (seizoen, email);
