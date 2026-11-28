// Pakketregels voor de dienstenrooster. Dit bestand draait zowel in de browser
// (meetellen terwijl een lid kiest) als in de Worker (de echte controle).
// Datums zijn overal strings "YYYY-MM-DD".

const DAGEN = ["zo", "ma", "di", "wo", "do", "vr", "za"];
const MAANDEN = ["jan", "feb", "mrt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];

function naarUTC(datum) {
  const [j, m, d] = datum.split("-").map(Number);
  return new Date(Date.UTC(j, m - 1, d));
}

function vanUTC(dt) {
  return dt.toISOString().slice(0, 10);
}

export function plusDagen(datum, n) {
  const dt = naarUTC(datum);
  dt.setUTCDate(dt.getUTCDate() + n);
  return vanUTC(dt);
}

export function verschilInDagen(van, tot) {
  return Math.round((naarUTC(tot) - naarUTC(van)) / 86400000);
}

/** Vandaag in Nederlandse tijd, als "YYYY-MM-DD". */
export function vandaag(nu = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(nu);
}

/** "za 17 apr" */
export function kortDatum(datum) {
  const dt = naarUTC(datum);
  return `${DAGEN[dt.getUTCDay()]} ${dt.getUTCDate()} ${MAANDEN[dt.getUTCMonth()]}`;
}

/** Weekend en feestdagen zijn één soort dienst; de rest is doordeweeks. */
export function dagSoort(datum, config) {
  const dag = naarUTC(datum).getUTCDay();
  if (dag === 0 || dag === 6 || datum in (config.feestdagen ?? {})) return "weekend";
  return "doordeweeks";
}

/** Alle diensten van het seizoen, in volgorde. */
export function dienstDagen(config) {
  const uit = [];
  const geen = config.geenDienst ?? {};
  for (let d = config.seizoen.van; d <= config.seizoen.tot; d = plusDagen(d, 1)) {
    if (d in geen) continue;
    const soort = dagSoort(d, config);
    uit.push({ datum: d, soort, ...config.tijden[soort], feestdag: config.feestdagen?.[d] ?? null });
  }
  return uit;
}

export function zoekPakket(id, config) {
  return config.pakketten.find((p) => p.id === id) ?? null;
}

export function telKeuze(datums, config) {
  const telling = { weekend: 0, doordeweeks: 0 };
  for (const d of datums) telling[dagSoort(d, config)]++;
  return telling;
}

/**
 * Controleer een volledige keuze.
 * opties.bezet: Set met al geboekte datums; opties.vandaag: "YYYY-MM-DD".
 * Geeft { ok, fouten } terug; fouten zijn zinnen voor het lid.
 */
export function controleerKeuze(pakketId, datums, config, opties = {}) {
  const fouten = [];
  const pakket = zoekPakket(pakketId, config);
  if (!pakket) return { ok: false, fouten: ["Kies een pakket."] };
  if (!Array.isArray(datums)) return { ok: false, fouten: ["Kies je data."] };

  const geldig = new Set(dienstDagen(config).map((d) => d.datum));
  const bezet = opties.bezet ?? new Set();
  if (new Set(datums).size !== datums.length) fouten.push("Je hebt een datum dubbel gekozen.");
  for (const d of datums) {
    if (typeof d !== "string" || !geldig.has(d)) fouten.push(`${d} is geen dienst in dit seizoen.`);
    else if (opties.vandaag && d <= opties.vandaag) fouten.push(`${kortDatum(d)} is al voorbij.`);
    else if (bezet.has(d)) fouten.push(`${kortDatum(d)} is al door iemand anders gekozen.`);
  }
  if (fouten.length) return { ok: false, fouten };

  const telling = telKeuze(datums, config);
  for (const soort of ["weekend", "doordeweeks"]) {
    if (telling[soort] !== pakket[soort]) {
      const naam = soort === "weekend" ? "weekend- of feestdagen" : "doordeweekse avonden";
      fouten.push(`Dit pakket heeft ${pakket[soort]} ${naam}; je koos er ${telling[soort]}.`);
    }
  }
  return { ok: fouten.length === 0, fouten };
}

/** Mag het lid zijn eigen inschrijving nog annuleren? */
export function magZelfWijzigen(datums, vandaagStr, config) {
  if (!datums.length) return true;
  const eerste = [...datums].sort()[0];
  return verschilInDagen(vandaagStr, eerste) >= config.wijzigenTotDagenVooraf;
}

/** Verplaatsen en wisselen mag alleen binnen dezelfde soort dienst. */
export function zelfdeSoort(a, b, config) {
  return dagSoort(a, config) === dagSoort(b, config);
}

/**
 * Mag een lid zelf dienst a ruilen met (of verplaatsen naar) datum b?
 * Zelfde soort, beide nog niet geweest. Geeft null of een foutzin terug.
 */
export function ruilFout(a, b, config, vandaagStr) {
  if (a === b) return "Kies twee verschillende data.";
  const geldig = new Set(dienstDagen(config).map((d) => d.datum));
  if (!geldig.has(a) || !geldig.has(b)) return "Dat is geen dienst in dit seizoen.";
  if (a <= vandaagStr || b <= vandaagStr) return "Ruilen kan alleen met diensten die nog moeten komen.";
  if (!zelfdeSoort(a, b, config)) return "Ruilen kan alleen met een dienst van dezelfde soort (weekend/feestdag of doordeweeks), anders klopt het pakket niet meer.";
  return null;
}
