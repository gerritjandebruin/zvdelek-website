-- Een lid stelt voor zijn dienst te ruilen met die van een ander lid; dat lid
-- accepteert of wijst af. status: open, geaccepteerd, afgewezen, ingetrokken, vervallen.
CREATE TABLE ruilverzoeken (
  id          TEXT PRIMARY KEY,
  seizoen     INTEGER NOT NULL,
  van_datum   TEXT NOT NULL,
  van_relatie TEXT NOT NULL,
  naar_datum  TEXT NOT NULL,
  naar_relatie TEXT NOT NULL,
  door        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'open',
  aangemaakt  TEXT NOT NULL
);
CREATE INDEX ruil_van ON ruilverzoeken (van_relatie, status);
CREATE INDEX ruil_naar ON ruilverzoeken (naar_relatie, status);
