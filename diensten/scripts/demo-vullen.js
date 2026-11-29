// Vul de demodatabase met verzonnen leden en boekingen: node scripts/demo-vullen.js --local|--remote
//
// Wist alles in zvdelek-diensten-demo en zet er een vaste, verzonnen vereniging in:
// leden met partner, aspiranten, begunstigers, een paar boten op de wachtlijst,
// een rooster dat voor een deel gevuld is, een open ruilverzoek en een open
// gegevenswijziging. Draai het opnieuw om de demo terug te zetten. Alle adressen
// zijn @example.com; er staan geen echte persoonsgegevens in.

import { execSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import config from "../seizoen.json" with { type: "json" };
import { dienstDagen, zoekPakket } from "../public/regels.js";

const doel = process.argv.slice(2).find((a) => a === "--local" || a === "--remote");
if (!doel) {
  console.error("Gebruik: node scripts/demo-vullen.js --local|--remote");
  process.exit(1);
}

// Vaste pseudo-willekeur, zodat de demo er elke keer hetzelfde uitziet.
let zaad = 20270417;
const kans = () => {
  zaad = (zaad + 0x6d2b79f5) | 0;
  let t = Math.imul(zaad ^ (zaad >>> 15), 1 | zaad);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const kies = (lijst) => lijst[Math.floor(kans() * lijst.length)];

// [voornaam, achternaam, partner of null, type, boten]  (boot: [naam, ligplaats of "wachtlijst"])
const LEDEN = [
  ["Anna", "Jansen", "Peter", "Lid", [["Zeemeeuw", "B07"]]],
  ["Bram", "de Vries", null, "Lid", [["Waterhoen", "C02"]]],
  ["Carla", "Visser", null, "Begunstiger", []],
  ["Daan", "Bakker", "Sanne", "Lid", [["Lekzicht", "A04"]]],
  ["Eva", "Smit", null, "Lid", [["Rietvink", "A05"]]],
  ["Frank", "Mulder", "Ingrid", "Lid", [["Avondrood", "A06"]]],
  ["Gerda", "de Boer", null, "Lid", [["Fuut", "A09"]]],
  ["Hans", "Meijer", "Els", "Lid", [["Dobber", "A10"], ["Bijbootje", "wachtlijst"]]],
  ["Ilse", "de Graaf", null, "Aspirant", [["Kwikstaart", "B01"]]],
  ["Jan", "van Dijk", "Marja", "Lid", [["Noordster", "B02"]]],
  ["Karin", "Vos", null, "Lid", [["Pluvier", "B03"]]],
  ["Luuk", "Peters", null, "Aspirant", [["Snip", "B04"]]],
  ["Marieke", "Hendriks", "Tom", "Lid", [["Zwaluw", "B06"]]],
  ["Niels", "van Leeuwen", null, "Lid", [["Lepelaar", "B08"]]],
  ["Olga", "Dekker", null, "Begunstiger", []],
  ["Pieter", "Brouwer", "Anja", "Lid", [["Grutto", "B09"]]],
  ["Quinten", "de Wit", null, "Lid", [["Kievit", "B10"]]],
  ["Rianne", "Dijkstra", null, "Lid", [["Merel", "C03"]]],
  ["Sjoerd", "Smits", "Petra", "Lid", [["Aalscholver", "C04"]]],
  ["Tessa", "de Groot", null, "Aspirant", [["Tureluur", "wachtlijst"]]],
  ["Ulrich", "Schouten", null, "Lid", [["Reiger", "C05"]]],
  ["Vera", "Willems", "Bas", "Lid", [["Ijsvogel", "C06"]]],
  ["Wim", "van der Heijden", null, "Lid", [["Bergeend", "C07"]]],
  ["Yvonne", "Kok", null, "Lid", [["Torenvalk", "C08"]]],
  ["Zeger", "Jacobs", "Lies", "Lid", [["Wilde Zwaan", "D02"]]],
  ["Arjen", "Kuipers", null, "Lid", [["Krakeend", "A12"]]],
  ["Bianca", "van den Berg", null, "Begunstiger", []],
  ["Cees", "Bos", "Truus", "Lid", [["Meerkoet", "A14"]]],
];
// Deze blijven bewust zonder inschrijving, zodat je in de demo ook kunt kiezen.
const NIET_INGESCHREVEN = new Set(["Bram de Vries", "Luuk Peters", "Rianne Dijkstra", "Wim van der Heijden", "Arjen Kuipers"]);

const STRATEN = ["Lekboulevard", "Dorpsstraat", "Rijnkade", "Wijkersloot", "Handelskade", "Oudegracht", "Molenweg", "Sluisweg"];
const PLAATSEN = [["3433", "Nieuwegein"], ["3431", "Nieuwegein"], ["3432", "Vreeswijk"], ["3511", "Utrecht"], ["3992", "Houten"]];
const mailVan = (voor, achter) => `${voor}.${achter}`.toLowerCase().replace(/\s+/g, "").normalize("NFD").replace(/[^\w.]/g, "") + "@example.com";
const telefoon = () => `06 ${String(Math.floor(kans() * 90000000) + 10000000)}`;

const relaties = [];
const leden = [];
LEDEN.forEach(([voor, achter, partner, type, boten], i) => {
  const relatie = `D${String(101 + i)}`;
  const naam = `${voor} ${achter}`;
  const [pc, plaats] = kies(PLAATSEN);
  const letters = String.fromCharCode(65 + Math.floor(kans() * 26)) + String.fromCharCode(65 + Math.floor(kans() * 26));
  const schepen = boten.map(([boot, plek]) => `${boot}: ${plek === "wachtlijst" ? "op de wachtlijst" : `ligplaats ${plek}`}`).join("; ");
  relaties.push({ relatie, naam, type, schepen, straat: kies(STRATEN), huisnummer: String(1 + Math.floor(kans() * 120)), postcode: `${pc} ${letters}`, plaats });
  leden.push({ email: mailVan(voor, achter), naam, relatie, telefoon: telefoon() });
  if (partner) leden.push({ email: mailVan(partner, achter), naam: `${partner} ${achter}`, relatie, telefoon: kans() < 0.7 ? telefoon() : null });
});

// Boekingen: elke relatie met ligplaats (behalve NIET_INGESCHREVEN) kiest een pakket;
// een van de begunstigers helpt vrijwillig mee.
const vrij = { weekend: [], doordeweeks: [] };
for (const d of dienstDagen(config)) vrij[d.soort].push(d.datum);
const pak = (soort) => vrij[soort].splice(Math.floor(kans() * vrij[soort].length), 1)[0];
const inschrijvingen = [];
const diensten = [];
for (const r of relaties) {
  const doetMee = r.type === "Begunstiger" ? r.naam === "Olga Dekker" : !NIET_INGESCHREVEN.has(r.naam);
  if (!doetMee) continue;
  const pakket = zoekPakket(r.naam === "Anna Jansen" ? "a" : kies(["a", "a", "b", "c"]), config);
  const door = leden.find((l) => l.relatie === r.relatie).email;
  inschrijvingen.push({ relatie: r.relatie, naam: r.naam, pakket: pakket.id, door });
  for (const soort of ["weekend", "doordeweeks"]) {
    for (let n = 0; n < pakket[soort]; n++) diensten.push({ datum: pak(soort), relatie: r.relatie });
  }
}

// Een open ruilverzoek aan Anna, zodat je als Anna het accepteren kunt laten zien.
const anna = relaties.find((r) => r.naam === "Anna Jansen").relatie;
const daan = relaties.find((r) => r.naam === "Daan Bakker").relatie;
const soortVan = new Map(dienstDagen(config).map((d) => [d.datum, d.soort]));
const annaWeekend = diensten.filter((d) => d.relatie === anna && soortVan.get(d.datum) === "weekend").map((d) => d.datum).sort()[0];
const daanWeekend = diensten.filter((d) => d.relatie === daan && soortVan.get(d.datum) === "weekend").map((d) => d.datum).sort()[0];

const nu = new Date().toISOString();
const q = (s) => (s == null ? "NULL" : `'${String(s).replace(/'/g, "''")}'`);
const rij = (tabel, obj) => `INSERT INTO ${tabel} (${Object.keys(obj).join(", ")}) VALUES (${Object.values(obj).map(q).join(", ")});`;
const sql = [
  ...["sessies", "inloglinks", "adresbevestigingen", "wijzigingen", "ruilverzoeken", "diensten", "inschrijvingen", "leden", "relaties"]
    .map((t) => `DELETE FROM ${t};`),
  ...relaties.map((r) => rij("relaties", r)),
  ...leden.map((l) => rij("leden", l)),
  ...inschrijvingen.map((i) => rij("inschrijvingen", { seizoen: config.jaar, ...i, aangemaakt: nu })),
  ...diensten.map((d) => rij("diensten", { datum: d.datum, seizoen: config.jaar, relatie: d.relatie })),
  ...(annaWeekend && daanWeekend ? [rij("ruilverzoeken", {
    id: "demo-ruil-1", seizoen: config.jaar, van_datum: daanWeekend, van_relatie: daan, naar_datum: annaWeekend,
    naar_relatie: anna, door: mailVan("Daan", "Bakker"), status: "open", aangemaakt: nu,
  })] : []),
  rij("wijzigingen", {
    id: "demo-wijziging-1", relatie: relaties[4].relatie, door: leden.find((l) => l.relatie === relaties[4].relatie).email,
    wat: "Adres", oud: "Dorpsstraat 3, 3431 AB Nieuwegein", nieuw: `${relaties[4].straat} ${relaties[4].huisnummer}, ${relaties[4].postcode} ${relaties[4].plaats}`,
    aangemaakt: nu, verwerkt: null,
  }),
].join("\n");

const map = mkdtempSync(join(tmpdir(), "demo-"));
const bestand = join(map, "demo.sql");
writeFileSync(bestand, sql);
try {
  execSync(`npx wrangler d1 execute zvdelek-diensten-demo --env demo ${doel} --file "${bestand}" --yes`, { stdio: "inherit" });
  console.log(`Demo gevuld (${doel.slice(2)}): ${relaties.length} relaties, ${leden.length} adressen, ${inschrijvingen.length} inschrijvingen, ${diensten.length} diensten.`);
} finally {
  rmSync(map, { recursive: true, force: true });
}
