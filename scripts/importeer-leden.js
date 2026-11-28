// Ledenlijst inlezen: node scripts/importeer-leden.js --local|--remote [leden.csv]
// Het CSV-bestand heeft een kopregel met (minstens) de kolommen naam en email,
// gescheiden door ; of ,. De lijst in de database wordt in zijn geheel vervangen;
// inschrijvingen blijven staan.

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
const iNaam = kop.findIndex((k) => k === "naam");
const iEmail = kop.findIndex((k) => k === "email" || k === "e-mail");
if (iNaam < 0 || iEmail < 0) {
  console.error(`Kolommen 'naam' en 'email' niet gevonden in de kopregel: ${regels[0]}`);
  process.exit(1);
}

const leden = new Map();
for (const r of regels.slice(1)) {
  const v = r.split(scheiding).map((x) => x.trim().replace(/^"|"$/g, ""));
  const email = (v[iEmail] ?? "").toLowerCase();
  if (!email.includes("@")) { console.warn(`Overgeslagen (geen e-mail): ${v[iNaam] ?? r}`); continue; }
  leden.set(email, v[iNaam] || email);
}

const q = (s) => `'${s.replace(/'/g, "''")}'`;
const sql = ["DELETE FROM leden;", ...[...leden].map(([e, n]) => `INSERT INTO leden (email, naam) VALUES (${q(e)}, ${q(n)});`)].join("\n");
const map = mkdtempSync(join(tmpdir(), "leden-"));
const sqlBestand = join(map, "leden.sql");
writeFileSync(sqlBestand, sql);
try {
  execSync(`npx wrangler d1 execute zvdelek-diensten ${doel} --file "${sqlBestand}" --yes`, { stdio: "inherit" });
  console.log(`${leden.size} leden geïmporteerd (${doel.slice(2)}).`);
} finally {
  rmSync(map, { recursive: true, force: true });
}
