-- Adres per relatie (huishouden), uit de administratie; leden kunnen het zelf wijzigen.
ALTER TABLE relaties ADD COLUMN straat TEXT;
ALTER TABLE relaties ADD COLUMN huisnummer TEXT;
ALTER TABLE relaties ADD COLUMN postcode TEXT;
ALTER TABLE relaties ADD COLUMN plaats TEXT;

-- Een nieuw of gewijzigd mailadres wordt pas actief als de link in de mail aan
-- dat adres is aangeklikt. oud_email leeg = adres toevoegen (partner).
-- Na de eerste klik staat toegepast gevuld: daarna logt de link alleen nog in.
CREATE TABLE adresbevestigingen (
  hash        TEXT PRIMARY KEY,
  relatie     TEXT NOT NULL,
  oud_email   TEXT,
  nieuw_email TEXT NOT NULL,
  naam        TEXT NOT NULL,
  door        TEXT NOT NULL,
  verloopt    INTEGER NOT NULL,
  toegepast   TEXT
);

-- Wijzigingen door leden, die de beheerder nog in de administratie moet verwerken.
CREATE TABLE wijzigingen (
  id         TEXT PRIMARY KEY,
  relatie    TEXT NOT NULL,
  door       TEXT NOT NULL,
  wat        TEXT NOT NULL,
  oud        TEXT,
  nieuw      TEXT,
  aangemaakt TEXT NOT NULL,
  verwerkt   TEXT
);
CREATE INDEX wijzigingen_open ON wijzigingen (verwerkt);
