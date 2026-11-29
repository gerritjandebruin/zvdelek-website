-- Een relatie is een lid of aspirant (één boot, één huishouden): die kiest één
-- pakket per seizoen. Wordt vervangen met scripts/importeer-leden.js.
CREATE TABLE relaties (
  relatie TEXT PRIMARY KEY,
  naam    TEXT NOT NULL
);

-- Wie mag inloggen: hoofdcontact en eventuele partners, elk met een eigen adres.
CREATE TABLE leden (
  email   TEXT PRIMARY KEY,
  naam    TEXT NOT NULL,
  relatie TEXT NOT NULL
);
CREATE INDEX leden_relatie ON leden (relatie);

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

-- Eén pakket per relatie per seizoen. De naam staat er als momentopname bij,
-- zodat het rooster leesbaar blijft als iemand van de ledenlijst verdwijnt.
CREATE TABLE inschrijvingen (
  seizoen    INTEGER NOT NULL,
  relatie    TEXT NOT NULL,
  naam       TEXT NOT NULL,
  pakket     TEXT NOT NULL,
  door       TEXT NOT NULL,
  aangemaakt TEXT NOT NULL,
  PRIMARY KEY (seizoen, relatie)
);

-- Eén relatie per dienst: de datum is de sleutel.
CREATE TABLE diensten (
  datum   TEXT PRIMARY KEY,
  seizoen INTEGER NOT NULL,
  relatie TEXT NOT NULL
);
CREATE INDEX diensten_relatie ON diensten (seizoen, relatie);
