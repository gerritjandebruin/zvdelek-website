// Ledenlijst inlezen: node scripts/importeer-leden.js --local|--remote [leden.csv]
//
// Het CSV-bestand heeft een kopregel, gescheiden door ; of ,, met de kolommen:
//   relatie     lidnummer; één pakket per relatie (optioneel, standaard het e-mailadres)
//   relatienaam naam in het rooster (optioneel, standaard naam)
//   naam        naam van deze contactpersoon
//   email       mag leeg zijn: dan kan de beheerder namens dit lid inschrijven
// Meerdere regels met dezelfde relatie zijn hoofdcontact en partner(s).
// Relaties en ledenlijst worden in hun geheel vervangen; inschrijvingen blijven staan.

import { execSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const args = process.argv.slice(2);
const doel = args.find((a) => a === "--local" || a === "--remote");
const bestand = args.find((a) => !a.startsWith("--")) ?? "leden.csv";
if (!doel) {
  console.error("Gebruik: node scripts/importeer-leden.js --local|--remote [leden.csv]");
  process.exit(1);
}

const regels = readFileSync(bestand, "utf8").replace(/^﻿/, "").split(/\r?\n/).filter((r) => r.trim());
const scheiding = regels[0].includes(";") ? ";" : ",";
const kop = regels[0].split(scheiding).map((k) => k.trim().toLowerCase().replace(/^"|"$/g, ""));
const kolom = (...namen) => kop.findIndex((k) => namen.includes(k));
const iRelatie = kolom("relatie"), iRelatienaam = kolom("relatienaam"), iNaam = kolom("naam"), iEmail = kolom("email", "e-mail");
if (iNaam < 0 || iEmail < 0) {
  console.error(`Kolommen 'naam' en 'email' niet gevonden in de kopregel: ${regels[0]}`);
  process.exit(1);
}

const relaties = new Map();
const leden = new Map();
for (const r of regels.slice(1)) {
  const v = r.split(scheiding).map((x) => x.trim().replace(/^"|"$/g, ""));
  const email = (v[iEmail] ?? "").toLowerCase();
  const naam = v[iNaam] || email;
  const relatie = (iRelatie >= 0 && v[iRelatie]) || email;
  if (!relatie) { console.warn(`Overgeslagen (geen relatie en geen e-mail): ${r}`); continue; }
  if (!relaties.has(relatie)) relaties.set(relatie, (iRelatienaam >= 0 && v[iRelatienaam]) || naam);
  if (email.includes("@")) {
    if (leden.has(email)) console.warn(`Dubbel adres, eerste regel telt: ${email}`);
    else leden.set(email, { naam, relatie });
  } else {
    console.warn(`Geen e-mail: ${naam} (${relatie}); inschrijven kan alleen via de beheerder.`);
  }
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const sql = [
  "DELETE FROM leden;",
  "DELETE FROM relaties;",
  ...[...relaties].map(([r, n]) => `INSERT INTO relaties (relatie, naam) VALUES (${q(r)}, ${q(n)});`),
  ...[...leden].map(([e, l]) => `INSERT INTO leden (email, naam, relatie) VALUES (${q(e)}, ${q(l.naam)}, ${q(l.relatie)});`),
].join("\n");
const map = mkdtempSync(join(tmpdir(), "leden-"));
const sqlBestand = join(map, "leden.sql");
writeFileSync(sqlBestand, sql);
try {
  execSync(`npx wrangler d1 execute zvdelek-diensten ${doel} --file "${sqlBestand}" --yes`, { stdio: "inherit" });
  console.log(`${relaties.size} relaties en ${leden.size} adressen geïmporteerd (${doel.slice(2)}).`);
} finally {
  rmSync(map, { recursive: true, force: true });
}
