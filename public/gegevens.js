// Controle van persoonsgegevens die leden zelf wijzigen. Pure functies, zodat
// de pagina en de Worker dezelfde regels gebruiken.

export const MAX = { naam: 80, email: 120, straat: 80, huisnummer: 12, postcode: 12, plaats: 60 };

const schoon = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

export function normaalMail(v) {
  return schoon(v).toLowerCase();
}

export function mailFout(v) {
  const m = normaalMail(v);
  if (!m) return "Vul een mailadres in.";
  if (m.length > MAX.email) return "Dat mailadres is te lang.";
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)) return "Dat is geen geldig mailadres.";
  return null;
}

export function naamFout(v) {
  const n = schoon(v);
  if (!n) return "Vul een naam in.";
  if (n.length > MAX.naam) return "Die naam is te lang.";
  return null;
}

/** Nederlandse postcode als "1234 AB"; iets anders laten we staan (buitenland). */
export function normaalPostcode(v) {
  const p = schoon(v).toUpperCase();
  const nl = p.match(/^(\d{4})\s?([A-Z]{2})$/);
  return nl ? `${nl[1]} ${nl[2]}` : p;
}

/** Geeft { adres, fouten }: het opgeschoonde adres en een lijst met fouten. */
export function controleerAdres(invoer) {
  const adres = {
    straat: schoon(invoer?.straat),
    huisnummer: schoon(invoer?.huisnummer),
    postcode: normaalPostcode(invoer?.postcode),
    plaats: schoon(invoer?.plaats),
  };
  const fouten = [];
  const namen = { straat: "Straat", huisnummer: "Huisnummer", postcode: "Postcode", plaats: "Plaats" };
  for (const [veld, label] of Object.entries(namen)) {
    if (!adres[veld]) fouten.push(`${label} ontbreekt.`);
    else if (adres[veld].length > MAX[veld]) fouten.push(`${label} is te lang.`);
  }
  // Vier cijfers met letters erachter is bijna zeker een Nederlandse postcode met een tikfout;
  // alleen cijfers kan Belgisch of Duits zijn.
  if (/^\d{4} ?[A-Z]+$/.test(adres.postcode) && !/^\d{4} [A-Z]{2}$/.test(adres.postcode)) {
    fouten.push("Een Nederlandse postcode is vier cijfers en twee letters, zoals 3431 AA.");
  }
  return { adres, fouten };
}

export function adresTekst(a) {
  if (!a?.straat && !a?.plaats) return "";
  return `${a.straat ?? ""} ${a.huisnummer ?? ""}, ${a.postcode ?? ""} ${a.plaats ?? ""}`.replace(/\s+/g, " ").trim();
}
