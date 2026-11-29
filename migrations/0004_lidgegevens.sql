-- Alleen ter inzage voor het lid, uit de administratie: telefoon wijzigt het lid
-- in Socie, type en schepen meldt het aan de ledenadministratie.
ALTER TABLE leden ADD COLUMN telefoon TEXT;
ALTER TABLE relaties ADD COLUMN type TEXT;
ALTER TABLE relaties ADD COLUMN schepen TEXT;
