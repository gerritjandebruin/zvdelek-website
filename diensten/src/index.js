// Worker: API voor de dienstenrooster. De statische pagina's in public/ worden
// door Cloudflare zelf geserveerd; alleen /api/* komt hier binnen.
//
// Een relatie (lid of aspirant, één boot) kiest één pakket. Iedereen met een
// adres bij die relatie (hoofdcontact, partner) kan inloggen en namens de
// relatie inschrijven.

import config from "../seizoen.json";
import {
  controleerKeuze, dienstDagen, kortDatum, magZelfWijzigen, ruilFout, vandaag, zelfdeSoort, zoekPakket,
} from "../public/regels.js";
import { adresTekst, controleerAdres, mailFout, naamFout, normaalMail } from "../public/gegevens.js";
import { dienstenTekst, maakIcs, stuurMail } from "./mail.js";

const SEIZOEN = config.jaar;
const LINK_MINUTEN = 60;
const SESSIE_DAGEN = 30;
const MAX_LINKS_PER_KWARTIER = 3;
const BEVESTIG_UREN = 48;
const DEMO_BEHEERDER = "beheerder@example.com";

// Demomodus (env.DEMO = "1"): verzonnen leden, inloggen zonder mail en een extra
// beheerdersadres. Wordt per verzoek gezet; elke omgeving heeft één vaste waarde.
let DEMO = false;

class Fout extends Error {
  constructor(status, bericht) { super(bericht); this.status = status; }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });

export default {
  async fetch(request, env) {
    DEMO = env.DEMO === "1";
    try {
      return await route(request, env);
    } catch (e) {
      if (e instanceof Fout) return json({ fout: e.message }, e.status);
      console.error(e);
      return json({ fout: "Er ging iets mis. Probeer het later opnieuw." }, 500);
    }
  },
};

async function route(request, env) {
  const url = new URL(request.url);
  const pad = url.pathname;
  const methode = request.method;
  const nu = vandaagVoor(env);

  if (pad === "/api/config" && methode === "GET") return json(publiekeConfig(nu));
  if (pad === "/api/login" && methode === "POST") return vraagLinkAan(request, env, url);
  if (pad === "/api/login" && methode === "GET") return logIn(env, url);
  if (pad === "/api/uitloggen" && methode === "POST") return logUit(request, env);
  if (pad === "/api/gegevens/bevestig" && methode === "GET") return bevestigAdres(env, url);
  if (DEMO && pad === "/api/demo/accounts" && methode === "GET") return json(await demoAccounts(env));
  if (DEMO && pad === "/api/demo/login" && methode === "POST") return demoLogin(request, env);

  const gebruiker = await haalGebruiker(request, env);
  if (!gebruiker) throw new Fout(401, "Je bent niet ingelogd.");

  if (pad === "/api/ik" && methode === "GET") return json(await mijnStand(env, gebruiker, nu));
  if (pad === "/api/diensten" && methode === "GET") return json(await rooster(env, gebruiker));
  if (pad === "/api/boek" && methode === "POST") {
    if (!gebruiker.relatie) throw new Fout(403, "Alleen leden kunnen diensten boeken.");
    if (nu < config.inschrijvingOpen) throw new Fout(403, `De inschrijving opent op ${kortDatum(config.inschrijvingOpen)}.`);
    const { pakket, datums } = await request.json();
    return json(await boek(env, { relatie: gebruiker.relatie, naam: gebruiker.relatienaam }, pakket, datums, nu, gebruiker.email));
  }
  if (pad === "/api/annuleer" && methode === "POST") {
    if (!gebruiker.relatie) throw new Fout(404, "Je hebt geen inschrijving.");
    const datums = await datumsVan(env, gebruiker.relatie);
    if (!datums.length) throw new Fout(404, "Je hebt geen inschrijving.");
    if (!magZelfWijzigen(datums, nu, config)) {
      throw new Fout(403, `Annuleren kan tot ${config.wijzigenTotDagenVooraf} dagen voor je eerste dienst. Neem contact op met ${config.contact}.`);
    }
    await annuleer(env, gebruiker.relatie, `${gebruiker.naam} heeft de inschrijving geannuleerd.`);
    return json({ ok: true });
  }

  if (pad === "/api/verplaats" && methode === "POST") {
    const { van, naar } = await request.json().catch(() => ({}));
    return json(await verplaatsEigen(env, gebruiker, van, naar, nu));
  }
  if (pad === "/api/ruil" && methode === "GET") return json(await mijnRuilverzoeken(env, gebruiker));
  if (pad === "/api/ruil" && methode === "POST") {
    const { mijn, jouw } = await request.json().catch(() => ({}));
    return json(await vraagRuil(env, gebruiker, mijn, jouw, nu, url.origin));
  }
  const ruil = pad.match(/^\/api\/ruil\/([\w-]+)\/(accepteer|afwijzen|intrekken)$/);
  if (ruil && methode === "POST") return json(await beantwoordRuil(env, gebruiker, ruil[1], ruil[2], nu));

  if (pad === "/api/gegevens" && methode === "GET") return json(await mijnGegevens(env, gebruiker));
  const gegevens = pad.match(/^\/api\/gegevens\/(adres|naam|mail|verwijder)$/);
  if (gegevens && methode === "POST") {
    if (!gebruiker.relatie) throw new Fout(403, "Alleen leden hebben gegevens in de ledenlijst.");
    const body = await request.json().catch(() => ({}));
    if (gegevens[1] === "adres") return json(await wijzigAdres(env, gebruiker, body));
    if (gegevens[1] === "naam") return json(await wijzigNaam(env, gebruiker, body));
    if (gegevens[1] === "mail") return json(await vraagMailWijziging(env, gebruiker, body, url.origin));
    return json(await verwijderAdres(env, gebruiker, body));
  }

  if (pad.startsWith("/api/beheer/")) {
    if (!gebruiker.beheerder) throw new Fout(403, "Alleen voor de beheerder.");
    return beheer(request, env, pad.slice("/api/beheer/".length), methode, nu, gebruiker);
  }
  throw new Fout(404, "Onbekende route.");
}

// ---------- tijd en config ----------

function vandaagVoor(env) {
  // TEST_VANDAAG staat alleen in .dev.vars, om lokaal een datum te kunnen spelen.
  return env.TEST_VANDAAG || vandaag();
}

/** Alles wat regels.js in de browser nodig heeft; alleen `beheerders` blijft binnen. */
function publiekeConfig(nu) {
  const { beheerders, ...rest } = config;
  return { ...rest, vandaag: nu, demo: DEMO };
}

const dienstOp = new Map(dienstDagen(config).map((d) => [d.datum, d]));

// ---------- inloggen ----------

async function sha256(tekst) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(tekst));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function nieuwToken() {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const normaal = (email) => String(email ?? "").trim().toLowerCase();
const isBeheerder = (email) => config.beheerders.map(normaal).includes(email) || (DEMO && email === DEMO_BEHEERDER);

async function zoekLid(env, email) {
  return env.DB.prepare(
    `SELECT l.email, l.naam, l.relatie, r.naam AS relatienaam, r.type
     FROM leden l JOIN relaties r ON r.relatie = l.relatie WHERE l.email = ?`).bind(email).first();
}

async function zoekRelatie(env, relatie) {
  return env.DB.prepare("SELECT relatie, naam FROM relaties WHERE relatie = ?").bind(relatie).first();
}

async function vraagLinkAan(request, env, url) {
  const { email: ruw } = await request.json().catch(() => ({}));
  const email = normaal(ruw);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Fout(400, "Vul een geldig e-mailadres in.");
  const antwoord = json({ ok: true, bericht: `Als ${email} in de ledenlijst staat, krijg je binnen een paar minuten een mail met een inloglink. Niets ontvangen? Kijk in je spam of mail ${config.contact}.` });

  const tijd = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM inloglinks WHERE verloopt < ?").bind(tijd),
    env.DB.prepare("DELETE FROM sessies WHERE verloopt < ?").bind(tijd),
  ]);
  const lid = await zoekLid(env, email);
  if (!lid && !isBeheerder(email)) return antwoord;

  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM inloglinks WHERE email = ? AND verloopt > ?")
    .bind(email, tijd + (LINK_MINUTEN - 15) * 60000).first("n");
  if (recent >= MAX_LINKS_PER_KWARTIER) return antwoord;

  const token = nieuwToken();
  await env.DB.prepare("INSERT INTO inloglinks (hash, email, verloopt) VALUES (?, ?, ?)")
    .bind(await sha256(token), email, tijd + LINK_MINUTEN * 60000).run();
  const link = `${url.origin}/api/login?token=${token}`;
  await stuurMail(env, {
    aan: [email],
    onderwerp: "Inloggen dienstenrooster ZV de Lek",
    tekst: `Hallo ${lid?.naam ?? ""},\n\nMet deze link log je in op het dienstenrooster van ZV de Lek. De link werkt ${LINK_MINUTEN} minuten.\n\n${link}\n\nHeb je dit niet aangevraagd? Dan kun je deze mail negeren.\n\nZV de Lek`,
  });
  return antwoord;
}

async function logIn(env, url) {
  // De link is herbruikbaar tot hij verloopt: virusscanners in de mail
  // openen links vaak al vóór het lid, dan zou een eenmalige link al op zijn.
  const token = url.searchParams.get("token") ?? "";
  const rij = await env.DB.prepare("SELECT email FROM inloglinks WHERE hash = ? AND verloopt > ?")
    .bind(await sha256(token), Date.now()).first();
  if (!rij) return Response.redirect(`${url.origin}/?fout=link`, 302);

  return logInEnGa(env, rij.email, "/");
}

/** Maak een sessie voor dit adres; geeft de Set-Cookie-waarde. */
async function nieuweSessie(env, email) {
  const sessie = nieuwToken();
  await env.DB.prepare("INSERT INTO sessies (hash, email, verloopt) VALUES (?, ?, ?)")
    .bind(await sha256(sessie), email, Date.now() + SESSIE_DAGEN * 86400000).run();
  return `sessie=${sessie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSIE_DAGEN * 86400}`;
}

/** Maak een sessie voor dit adres en stuur door naar `naar`. */
async function logInEnGa(env, email, naar) {
  return new Response(null, { status: 302, headers: { Location: naar, "Set-Cookie": await nieuweSessie(env, email) } });
}

// ---------- demo ----------

/** De accounts waarmee je in de demo kunt inloggen. */
async function demoAccounts(env) {
  const { results } = await env.DB.prepare(
    `SELECT l.email, l.naam, r.naam AS relatienaam, r.type,
       EXISTS (SELECT 1 FROM inschrijvingen i WHERE i.seizoen = ? AND i.relatie = l.relatie) AS ingeschreven
     FROM leden l JOIN relaties r ON r.relatie = l.relatie ORDER BY l.naam`).bind(SEIZOEN).all();
  return [{ email: DEMO_BEHEERDER, naam: "Beheerder (penningmeester)", beheerder: true }, ...results];
}

/** Inloggen zonder mail; alleen in de demo, en alleen als een bestaand demo-account. */
async function demoLogin(request, env) {
  const { email: ruw } = await request.json().catch(() => ({}));
  const email = normaal(ruw);
  if (!(await zoekLid(env, email)) && !isBeheerder(email)) throw new Fout(404, "Dat is geen demo-account.");
  return json({ ok: true }, 200, { "Set-Cookie": await nieuweSessie(env, email) });
}

function sessieToken(request) {
  const m = (request.headers.get("Cookie") ?? "").match(/(?:^|;\s*)sessie=([^;]+)/);
  return m ? m[1] : null;
}

async function haalGebruiker(request, env) {
  const token = sessieToken(request);
  if (!token) return null;
  const rij = await env.DB.prepare("SELECT email FROM sessies WHERE hash = ? AND verloopt > ?")
    .bind(await sha256(token), Date.now()).first();
  if (!rij) return null;
  const lid = await zoekLid(env, rij.email);
  const beheerder = isBeheerder(rij.email);
  if (!lid && !beheerder) return null; // van de ledenlijst gehaald
  return {
    email: rij.email,
    naam: lid?.naam ?? rij.email,
    relatie: lid?.relatie ?? null,
    relatienaam: lid?.relatienaam ?? null,
    type: lid?.type ?? null,
    beheerder,
  };
}

async function logUit(request, env) {
  const token = sessieToken(request);
  if (token) await env.DB.prepare("DELETE FROM sessies WHERE hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": "sessie=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
}

// ---------- boeken ----------

async function datumsVan(env, relatie) {
  const { results } = await env.DB.prepare("SELECT datum FROM diensten WHERE seizoen = ? AND relatie = ? ORDER BY datum")
    .bind(SEIZOEN, relatie).all();
  return results.map((r) => r.datum);
}

async function bezetteDatums(env) {
  const { results } = await env.DB.prepare("SELECT datum FROM diensten WHERE seizoen = ?").bind(SEIZOEN).all();
  return new Set(results.map((r) => r.datum));
}

async function inschrijvingVan(env, relatie) {
  return env.DB.prepare("SELECT relatie, naam, pakket FROM inschrijvingen WHERE seizoen = ? AND relatie = ?")
    .bind(SEIZOEN, relatie).first();
}

async function mijnStand(env, gebruiker, nu) {
  const inschrijving = gebruiker.relatie ? await inschrijvingVan(env, gebruiker.relatie) : null;
  const datums = inschrijving ? await datumsVan(env, gebruiker.relatie) : [];
  return {
    ...gebruiker,
    inschrijving: inschrijving ? { pakket: inschrijving.pakket, diensten: datums.map((d) => dienstOp.get(d)) } : null,
    magWijzigen: magZelfWijzigen(datums, nu, config),
  };
}

/** Het hele rooster met namen: leden mogen zien wie wanneer dienst heeft. */
async function rooster(env, gebruiker) {
  const { results } = await env.DB.prepare(
    `SELECT d.datum, d.relatie, i.naam FROM diensten d
     LEFT JOIN inschrijvingen i ON i.seizoen = d.seizoen AND i.relatie = d.relatie
     WHERE d.seizoen = ?`).bind(SEIZOEN).all();
  const geboekt = new Map(results.map((r) => [r.datum, r]));
  return dienstDagen(config).map((d) => {
    const g = geboekt.get(d.datum);
    return { ...d, naam: g ? g.naam : null, eigen: !!g && g.relatie === gebruiker.relatie };
  });
}

async function boek(env, rel, pakket, datums, nu, door) {
  const controle = controleerKeuze(pakket, datums, config, { bezet: await bezetteDatums(env), vandaag: nu });
  if (!controle.ok) throw new Fout(400, controle.fouten.join(" "));

  // De batch is één transactie: de primaire sleutels voorkomen dat twee leden
  // tegelijk dezelfde dag krijgen, of dat een relatie twee pakketten boekt.
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO inschrijvingen (seizoen, relatie, naam, pakket, door, aangemaakt) VALUES (?, ?, ?, ?, ?, ?)")
        .bind(SEIZOEN, rel.relatie, rel.naam, pakket, door, new Date().toISOString()),
      ...datums.map((d) => env.DB.prepare("INSERT INTO diensten (datum, seizoen, relatie) VALUES (?, ?, ?)").bind(d, SEIZOEN, rel.relatie)),
    ]);
  } catch (e) {
    if (await inschrijvingVan(env, rel.relatie)) throw new Fout(409, "Er is dit seizoen al een pakket gekozen voor dit lid.");
    throw new Fout(409, "Een of meer data zijn net door iemand anders gekozen. Kies opnieuw.");
  }
  const mail = await bevestig(env, rel.relatie, `Er is ingeschreven met pakket ${pakket}: ${zoekPakket(pakket, config).naam}.`);
  return { ok: true, mail };
}

/**
 * Stuur alle adressen van de relatie de actuele diensten.
 * Geeft "verstuurd", "mislukt" of "geen adres" terug.
 */
async function bevestig(env, relatie, inleiding) {
  const { results } = await env.DB.prepare("SELECT email FROM leden WHERE relatie = ?").bind(relatie).all();
  if (!results.length) return "geen adres";
  const naam = (await inschrijvingVan(env, relatie))?.naam ?? (await zoekRelatie(env, relatie))?.naam ?? "";
  const diensten = (await datumsVan(env, relatie)).map((d) => dienstOp.get(d));
  const tekst = diensten.length
    ? `Hallo ${naam},\n\n${inleiding}\n\nJe diensten in ${SEIZOEN}:\n${dienstenTekst(diensten)}\n\nIn de bijlage staan ze als agendabestand. Wijzigen of annuleren kan tot ${config.wijzigenTotDagenVooraf} dagen voor je eerste dienst via het dienstenrooster; daarna via ${config.contact}.\n\nZV de Lek`
    : `Hallo ${naam},\n\n${inleiding}\n\nJe hebt nu geen diensten in ${SEIZOEN}. Vergeet niet opnieuw een pakket te kiezen.\n\nZV de Lek`;
  try {
    await stuurMail(env, {
      aan: results.map((r) => r.email),
      onderwerp: `Je havendiensten ${SEIZOEN} - ZV de Lek`,
      tekst,
      bijlage: diensten.length ? { naam: "havendiensten.ics", type: "text/calendar", inhoud: maakIcs(diensten, config) } : null,
    });
    return "verstuurd";
  } catch (e) {
    console.error(e);
    return "mislukt";
  }
}

async function annuleer(env, relatie, inleiding) {
  await vervalVerzoeken(env, await datumsVan(env, relatie));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM diensten WHERE seizoen = ? AND relatie = ?").bind(SEIZOEN, relatie),
    env.DB.prepare("DELETE FROM inschrijvingen WHERE seizoen = ? AND relatie = ?").bind(SEIZOEN, relatie),
  ]);
  return bevestig(env, relatie, inleiding);
}

// ---------- ruilen door leden ----------

async function eigenaar(env, datum) {
  return (await env.DB.prepare("SELECT relatie FROM diensten WHERE datum = ?").bind(datum).first())?.relatie ?? null;
}

async function relatieNaam(env, relatie) {
  return (await inschrijvingVan(env, relatie))?.naam ?? (await zoekRelatie(env, relatie))?.naam ?? relatie;
}

/** Losse mail aan alle adressen van een relatie; geeft dezelfde status als bevestig. */
async function mailRelatie(env, relatie, onderwerp, tekst) {
  const { results } = await env.DB.prepare("SELECT email FROM leden WHERE relatie = ?").bind(relatie).all();
  if (!results.length) return "geen adres";
  try {
    await stuurMail(env, { aan: results.map((r) => r.email), onderwerp, tekst });
    return "verstuurd";
  } catch (e) {
    console.error(e);
    return "mislukt";
  }
}

/** Open ruilverzoeken over deze data kloppen niet meer. */
async function vervalVerzoeken(env, datums, behalve = "") {
  for (const d of datums) {
    await env.DB.prepare(
      `UPDATE ruilverzoeken SET status = 'vervallen'
       WHERE status = 'open' AND id != ? AND (van_datum = ? OR naar_datum = ?)`).bind(behalve, d, d).run();
  }
}

const tijdVan = (datum) => { const d = dienstOp.get(datum); return `${kortDatum(datum)} ${d.van}–${d.tot}`; };

async function verplaatsEigen(env, gebruiker, van, naar, nu) {
  if (!gebruiker.relatie) throw new Fout(403, "Alleen leden kunnen diensten verplaatsen.");
  const fout = ruilFout(van, naar, config, nu);
  if (fout) throw new Fout(400, fout);
  if ((await eigenaar(env, van)) !== gebruiker.relatie) throw new Fout(403, "Dat is niet jouw dienst.");
  if (await eigenaar(env, naar)) throw new Fout(409, `${kortDatum(naar)} is al bezet. Stel een ruil voor.`);
  try {
    await env.DB.prepare("UPDATE diensten SET datum = ? WHERE datum = ? AND relatie = ?").bind(naar, van, gebruiker.relatie).run();
  } catch {
    throw new Fout(409, `${kortDatum(naar)} is net door iemand anders gekozen.`);
  }
  await vervalVerzoeken(env, [van]);
  return { ok: true, mail: await bevestig(env, gebruiker.relatie, `${gebruiker.naam} heeft de dienst van ${kortDatum(van)} verplaatst naar ${kortDatum(naar)}.`) };
}

async function vraagRuil(env, gebruiker, mijn, jouw, nu, origin) {
  if (!gebruiker.relatie) throw new Fout(403, "Alleen leden kunnen ruilen.");
  const fout = ruilFout(mijn, jouw, config, nu);
  if (fout) throw new Fout(400, fout);
  if ((await eigenaar(env, mijn)) !== gebruiker.relatie) throw new Fout(403, "Dat is niet jouw dienst.");
  const ander = await eigenaar(env, jouw);
  if (!ander) throw new Fout(400, `Op ${kortDatum(jouw)} heeft nog niemand dienst; die kun je gewoon kiezen met verplaatsen.`);
  if (ander === gebruiker.relatie) throw new Fout(400, "Die dienst is al van jou.");
  const dubbel = await env.DB.prepare("SELECT 1 FROM ruilverzoeken WHERE status = 'open' AND van_datum = ? AND naar_datum = ?").bind(mijn, jouw).first();
  if (dubbel) throw new Fout(409, "Dit ruilverzoek staat al open.");
  const kanInloggen = await env.DB.prepare("SELECT 1 FROM leden WHERE relatie = ?").bind(ander).first();
  if (!kanInloggen) throw new Fout(400, `${await relatieNaam(env, ander)} heeft geen mailadres en kan dus niet online ruilen. Spreek het samen af en mail de ruil aan ${config.contact}.`);

  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO ruilverzoeken (id, seizoen, van_datum, van_relatie, naar_datum, naar_relatie, door, aangemaakt)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, SEIZOEN, mijn, gebruiker.relatie, jouw, ander, gebruiker.email, new Date().toISOString()).run();
  const naam = await relatieNaam(env, ander);
  const mail = await mailRelatie(env, ander, `Ruilverzoek havendienst ${kortDatum(jouw)} - ZV de Lek`,
    `Hallo ${naam},\n\n${gebruiker.relatienaam} wil graag een dienst met je ruilen. ${gebruiker.relatienaam} neemt jouw dienst over op ${tijdVan(jouw)} en jij doet dan de dienst op ${tijdVan(mijn)}.\n\nAccepteren of afwijzen doe je op het dienstenrooster: ${origin}\nLog in met je e-mailadres; het verzoek staat bovenaan.\n\nZV de Lek`);
  return { ok: true, mail };
}

async function mijnRuilverzoeken(env, gebruiker) {
  if (!gebruiker.relatie) return { ontvangen: [], verstuurd: [] };
  const { results } = await env.DB.prepare(
    `SELECT r.*, iv.naam AS van_naam, inr.naam AS naar_naam FROM ruilverzoeken r
     LEFT JOIN inschrijvingen iv ON iv.seizoen = r.seizoen AND iv.relatie = r.van_relatie
     LEFT JOIN inschrijvingen inr ON inr.seizoen = r.seizoen AND inr.relatie = r.naar_relatie
     WHERE r.seizoen = ? AND r.status = 'open' AND (r.van_relatie = ? OR r.naar_relatie = ?)
     ORDER BY r.aangemaakt`).bind(SEIZOEN, gebruiker.relatie, gebruiker.relatie).all();
  const ontvangen = results.filter((r) => r.naar_relatie === gebruiker.relatie)
    .map((r) => ({ id: r.id, naam: r.van_naam, jouwDatum: r.naar_datum, hunDatum: r.van_datum }));
  const verstuurd = results.filter((r) => r.van_relatie === gebruiker.relatie)
    .map((r) => ({ id: r.id, naam: r.naar_naam, jouwDatum: r.van_datum, hunDatum: r.naar_datum }));
  return { ontvangen, verstuurd };
}

async function beantwoordRuil(env, gebruiker, id, actie, nu) {
  const v = await env.DB.prepare("SELECT * FROM ruilverzoeken WHERE id = ?").bind(id).first();
  if (!v || v.status !== "open") throw new Fout(409, "Dit ruilverzoek staat niet meer open.");
  const isOntvanger = v.naar_relatie === gebruiker.relatie;
  const isAanvrager = v.van_relatie === gebruiker.relatie;
  const zet = (status) => env.DB.prepare("UPDATE ruilverzoeken SET status = ? WHERE id = ?").bind(status, id).run();

  if (actie === "intrekken") {
    if (!isAanvrager) throw new Fout(403, "Alleen wie het verzoek deed, kan het intrekken.");
    await zet("ingetrokken");
    return { ok: true };
  }
  if (!isOntvanger) throw new Fout(403, "Dit verzoek is niet aan jou gericht.");
  if (actie === "afwijzen") {
    await zet("afgewezen");
    const mail = await mailRelatie(env, v.van_relatie, "Ruilverzoek afgewezen - ZV de Lek",
      `Hallo ${await relatieNaam(env, v.van_relatie)},\n\n${gebruiker.relatienaam} kan helaas niet ruilen: je dienst van ${tijdVan(v.van_datum)} blijft staan. Probeer het eventueel met een ander lid.\n\nZV de Lek`);
    return { ok: true, mail };
  }

  // Accepteren: klopt alles nog? Iemand kan intussen hebben verplaatst of geannuleerd.
  const nogGoed = !ruilFout(v.van_datum, v.naar_datum, config, nu)
    && (await eigenaar(env, v.van_datum)) === v.van_relatie
    && (await eigenaar(env, v.naar_datum)) === v.naar_relatie;
  if (!nogGoed) {
    await zet("vervallen");
    throw new Fout(409, "Dit ruilverzoek klopt niet meer: een van de diensten is intussen veranderd of al geweest.");
  }
  const [a, b] = await env.DB.batch([
    env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ? AND relatie = ?").bind(v.naar_relatie, v.van_datum, v.van_relatie),
    env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ? AND relatie = ?").bind(v.van_relatie, v.naar_datum, v.naar_relatie),
    env.DB.prepare("UPDATE ruilverzoeken SET status = 'geaccepteerd' WHERE id = ?").bind(id),
  ]);
  if (a.meta.changes !== 1 || b.meta.changes !== 1) {
    // Precies tussen controle en ruil veranderd: de halve ruil terugdraaien.
    await env.DB.batch([
      ...(a.meta.changes ? [env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ?").bind(v.van_relatie, v.van_datum)] : []),
      ...(b.meta.changes ? [env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ?").bind(v.naar_relatie, v.naar_datum)] : []),
      env.DB.prepare("UPDATE ruilverzoeken SET status = 'vervallen' WHERE id = ?").bind(id),
    ]);
    throw new Fout(409, "Dit ruilverzoek klopt niet meer: een van de diensten is intussen veranderd.");
  }
  await vervalVerzoeken(env, [v.van_datum, v.naar_datum], id);
  const tekst = `De ruil tussen ${await relatieNaam(env, v.van_relatie)} (${kortDatum(v.van_datum)}) en ${gebruiker.relatienaam} (${kortDatum(v.naar_datum)}) is rond.`;
  const mails = [await bevestig(env, v.van_relatie, tekst), await bevestig(env, v.naar_relatie, tekst)];
  return { ok: true, mail: mails.find((m) => m !== "verstuurd") ?? "verstuurd" };
}

// ---------- eigen gegevens ----------
// Wijzigingen gelden direct in de tool; de beheerder krijgt ze als open punt om
// in de administratie te verwerken. Een nieuw mailadres wordt pas actief na een
// klik op de link in een mail aan dat adres.

const schoneNaam = (v) => String(v ?? "").trim().replace(/\s+/g, " ");

async function mijnGegevens(env, gebruiker) {
  if (!gebruiker.relatie) throw new Fout(404, "Je staat niet als lid in de ledenlijst.");
  const rel = await env.DB.prepare("SELECT relatie, naam, straat, huisnummer, postcode, plaats, type, schepen FROM relaties WHERE relatie = ?")
    .bind(gebruiker.relatie).first();
  const { results: contacten } = await env.DB.prepare("SELECT email, naam, telefoon FROM leden WHERE relatie = ? ORDER BY naam")
    .bind(gebruiker.relatie).all();
  const { results: wachtend } = await env.DB.prepare(
    "SELECT nieuw_email, oud_email, naam FROM adresbevestigingen WHERE relatie = ? AND verloopt > ? AND toegepast IS NULL ORDER BY verloopt")
    .bind(gebruiker.relatie, Date.now()).all();
  const actief = new Set(contacten.map((c) => c.email));
  return {
    relatie: rel.relatie,
    relatienaam: rel.naam,
    adres: { straat: rel.straat ?? "", huisnummer: rel.huisnummer ?? "", postcode: rel.postcode ?? "", plaats: rel.plaats ?? "" },
    type: rel.type ?? "",
    schepen: rel.schepen ? rel.schepen.split("; ") : [],
    contacten: contacten.map((c) => ({ ...c, ik: c.email === gebruiker.email })),
    wachtend: wachtend.filter((w) => !actief.has(w.nieuw_email)),
  };
}

async function meldWijziging(env, relatie, door, wat, oud, nieuw) {
  await env.DB.prepare("INSERT INTO wijzigingen (id, relatie, door, wat, oud, nieuw, aangemaakt) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID(), relatie, door, wat, oud ?? null, nieuw ?? null, new Date().toISOString()).run();
  const naam = await relatieNaam(env, relatie);
  try {
    await stuurMail(env, {
      aan: config.beheerders,
      onderwerp: `Ledengegevens gewijzigd: ${naam} (${relatie})`,
      tekst: `${door} heeft via het dienstenrooster de gegevens van ${naam} (${relatie}) gewijzigd.\n\n${wat}\nWas: ${oud || "(leeg)"}\nNu:  ${nieuw || "(leeg)"}\n\nDe wijziging geldt al in het dienstenrooster. Verwerk hem in de administratie en vink hem af op de beheerpagina; zolang hij openstaat, weigert de ledenimport.`,
    });
  } catch (e) {
    console.error(e);
  }
}

async function wijzigAdres(env, gebruiker, body) {
  const { adres, fouten } = controleerAdres(body);
  if (fouten.length) throw new Fout(400, fouten.join(" "));
  const oud = await env.DB.prepare("SELECT straat, huisnummer, postcode, plaats FROM relaties WHERE relatie = ?")
    .bind(gebruiker.relatie).first();
  if (adresTekst(oud) === adresTekst(adres)) return { ok: true, ongewijzigd: true };
  await env.DB.prepare("UPDATE relaties SET straat = ?, huisnummer = ?, postcode = ?, plaats = ? WHERE relatie = ?")
    .bind(adres.straat, adres.huisnummer, adres.postcode, adres.plaats, gebruiker.relatie).run();
  await meldWijziging(env, gebruiker.relatie, gebruiker.email, "Adres", adresTekst(oud), adresTekst(adres));
  return { ok: true };
}

/** Een contactpersoon van de eigen relatie; anders 404. */
async function contactVan(env, gebruiker, email) {
  const c = await env.DB.prepare("SELECT email, naam FROM leden WHERE email = ? AND relatie = ?")
    .bind(normaalMail(email), gebruiker.relatie).first();
  if (!c) throw new Fout(404, "Dat adres hoort niet bij jouw lidmaatschap.");
  return c;
}

async function wijzigNaam(env, gebruiker, body) {
  const fout = naamFout(body.naam);
  if (fout) throw new Fout(400, fout);
  const c = await contactVan(env, gebruiker, body.email);
  const naam = schoneNaam(body.naam);
  if (naam === c.naam) return { ok: true, ongewijzigd: true };
  await env.DB.prepare("UPDATE leden SET naam = ? WHERE email = ?").bind(naam, c.email).run();
  await meldWijziging(env, gebruiker.relatie, gebruiker.email, `Naam van ${c.email}`, c.naam, naam);
  return { ok: true };
}

/** Nieuw adres toevoegen (zonder `oud`) of een adres vervangen; stuurt een bevestigingslink. */
async function vraagMailWijziging(env, gebruiker, body, origin) {
  const fout = mailFout(body.nieuw);
  if (fout) throw new Fout(400, fout);
  const nieuw = normaalMail(body.nieuw);
  const oud = body.oud ? await contactVan(env, gebruiker, body.oud) : null;
  const naam = oud ? oud.naam : schoneNaam(body.naam);
  const nf = naamFout(naam);
  if (nf) throw new Fout(400, nf);
  const bestaand = await env.DB.prepare("SELECT relatie FROM leden WHERE email = ?").bind(nieuw).first();
  if (bestaand?.relatie === gebruiker.relatie) throw new Fout(409, "Dat adres staat al bij jouw lidmaatschap.");
  if (bestaand || isBeheerder(nieuw)) throw new Fout(409, `Dat adres is al in gebruik. Neem contact op met ${config.contact}.`);

  const tijd = Date.now();
  await env.DB.prepare("DELETE FROM adresbevestigingen WHERE verloopt < ?").bind(tijd).run();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM adresbevestigingen WHERE relatie = ? AND verloopt > ? AND toegepast IS NULL")
    .bind(gebruiker.relatie, tijd + (BEVESTIG_UREN * 60 - 15) * 60000).first("n");
  if (recent >= MAX_LINKS_PER_KWARTIER) {
    throw new Fout(429, "Je hebt net al een paar bevestigingsmails aangevraagd. Probeer het over een kwartier opnieuw.");
  }

  const token = nieuwToken();
  await env.DB.prepare(
    "INSERT INTO adresbevestigingen (hash, relatie, oud_email, nieuw_email, naam, door, verloopt) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(await sha256(token), gebruiker.relatie, oud?.email ?? null, nieuw, naam, gebruiker.email, tijd + BEVESTIG_UREN * 3600000).run();
  await stuurMail(env, {
    aan: [nieuw],
    onderwerp: "Bevestig je mailadres - dienstenrooster ZV de Lek",
    tekst: `Hallo ${naam},\n\n${gebruiker.naam} heeft dit adres opgegeven voor het dienstenrooster van ZV de Lek (lid ${gebruiker.relatienaam}). Klik op de link om het te bevestigen; daarna kun je met dit adres inloggen. De link werkt ${BEVESTIG_UREN} uur.\n\n${origin}/api/gegevens/bevestig?token=${token}\n\nKlopt dit niet? Dan kun je deze mail negeren.\n\nZV de Lek`,
  });
  return {
    ok: true,
    bericht: `We hebben een bevestigingslink gestuurd naar ${nieuw}. Het adres wordt actief zodra die link is aangeklikt.`,
    // In de demo gaat er geen mail uit; dan krijgt de pagina de link zelf.
    ...(DEMO ? { demoLink: `${origin}/api/gegevens/bevestig?token=${token}` } : {}),
  };
}

async function bevestigAdres(env, url) {
  // Net als de inloglink herbruikbaar tot hij verloopt, omdat virusscanners links
  // al vóór de ontvanger openen. Na de eerste klik logt hij alleen nog in, en alleen
  // zolang het adres nog bij dit lid hoort (anders zou een oude link een weggehaald
  // adres terugzetten).
  const token = url.searchParams.get("token") ?? "";
  const b = await env.DB.prepare("SELECT * FROM adresbevestigingen WHERE hash = ? AND verloopt > ?")
    .bind(await sha256(token), Date.now()).first();
  if (!b) return Response.redirect(`${url.origin}/?fout=link`, 302);

  const huidig = await env.DB.prepare("SELECT relatie FROM leden WHERE email = ?").bind(b.nieuw_email).first();
  if (b.toegepast) {
    return huidig?.relatie === b.relatie
      ? logInEnGa(env, b.nieuw_email, "/?gegevens=bevestigd")
      : Response.redirect(`${url.origin}/?fout=link`, 302);
  }
  if (huidig || isBeheerder(b.nieuw_email)) return Response.redirect(`${url.origin}/?fout=adres`, 302);
  const markeer = env.DB.prepare("UPDATE adresbevestigingen SET toegepast = ? WHERE hash = ?").bind(new Date().toISOString(), b.hash);

  if (b.oud_email) {
    const r = await env.DB.batch([
      env.DB.prepare("UPDATE leden SET email = ? WHERE email = ? AND relatie = ?").bind(b.nieuw_email, b.oud_email, b.relatie),
      env.DB.prepare("UPDATE sessies SET email = ? WHERE email = ? AND EXISTS (SELECT 1 FROM leden WHERE email = ?)")
        .bind(b.nieuw_email, b.oud_email, b.nieuw_email),
      env.DB.prepare("DELETE FROM inloglinks WHERE email = ?").bind(b.oud_email),
      markeer,
    ]);
    if (r[0].meta.changes !== 1) return Response.redirect(`${url.origin}/?fout=link`, 302);
    await meldWijziging(env, b.relatie, b.door, `Mailadres van ${b.naam}`, b.oud_email, b.nieuw_email);
    try {
      await stuurMail(env, {
        aan: [b.oud_email],
        onderwerp: "Je mailadres is gewijzigd - dienstenrooster ZV de Lek",
        tekst: `Hallo ${b.naam},\n\nJe mailadres voor het dienstenrooster van ZV de Lek is gewijzigd in ${b.nieuw_email}. Met dit adres kun je niet meer inloggen.\n\nWas dit niet de bedoeling? Mail dan ${config.contact}.\n\nZV de Lek`,
      });
    } catch (e) {
      console.error(e);
    }
  } else {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO leden (email, naam, relatie) VALUES (?, ?, ?)").bind(b.nieuw_email, b.naam, b.relatie),
      markeer,
    ]);
    await meldWijziging(env, b.relatie, b.door, "Mailadres toegevoegd", "", `${b.naam} <${b.nieuw_email}>`);
  }
  return logInEnGa(env, b.nieuw_email, "/?gegevens=bevestigd");
}

async function verwijderAdres(env, gebruiker, body) {
  const c = await contactVan(env, gebruiker, body.email);
  if (c.email === gebruiker.email) {
    throw new Fout(400, "Je eigen adres kun je niet weghalen. Wijzig het, of laat iemand anders van jouw lidmaatschap het weghalen.");
  }
  await env.DB.batch([
    env.DB.prepare("DELETE FROM leden WHERE email = ?").bind(c.email),
    env.DB.prepare("DELETE FROM sessies WHERE email = ?").bind(c.email),
    env.DB.prepare("DELETE FROM inloglinks WHERE email = ?").bind(c.email),
  ]);
  await meldWijziging(env, gebruiker.relatie, gebruiker.email, "Mailadres weggehaald", `${c.naam} <${c.email}>`, "");
  return { ok: true };
}

// ---------- beheer ----------

async function overzicht(env) {
  const { results } = await env.DB.prepare(
    `SELECT d.datum, d.relatie, i.naam, i.pakket, i.door, r.straat, r.huisnummer, r.postcode, r.plaats,
       (SELECT group_concat(email, ', ') FROM leden l WHERE l.relatie = d.relatie) AS emails
     FROM diensten d
     LEFT JOIN inschrijvingen i ON i.seizoen = d.seizoen AND i.relatie = d.relatie
     LEFT JOIN relaties r ON r.relatie = d.relatie
     WHERE d.seizoen = ?`).bind(SEIZOEN).all();
  const geboekt = new Map(results.map((r) => [r.datum, r]));
  const diensten = dienstDagen(config).map((d) => ({ ...d, ...(geboekt.get(d.datum) ?? {}) }));
  const { results: zonder } = await env.DB.prepare(
    `SELECT r.relatie, r.naam, (SELECT COUNT(*) FROM leden l WHERE l.relatie = r.relatie) AS adressen,
       (SELECT group_concat(email, ', ') FROM leden l WHERE l.relatie = r.relatie) AS emails
     FROM relaties r
     WHERE COALESCE(r.type, '') != 'Begunstiger'
       AND NOT EXISTS (SELECT 1 FROM inschrijvingen i WHERE i.seizoen = ? AND i.relatie = r.relatie)
     ORDER BY r.naam`).bind(SEIZOEN).all();
  return { seizoen: SEIZOEN, diensten, nietIngeschreven: zonder };
}

function csvVeld(v) {
  const s = String(v ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function beheer(request, env, actie, methode, nu, gebruiker) {
  if (actie === "overzicht" && methode === "GET") return json(await overzicht(env));
  if (actie === "wijzigingen" && methode === "GET") {
    const { results } = await env.DB.prepare(
      `SELECT w.id, w.relatie, r.naam AS relatienaam, w.door, w.wat, w.oud, w.nieuw, w.aangemaakt
       FROM wijzigingen w LEFT JOIN relaties r ON r.relatie = w.relatie
       WHERE w.verwerkt IS NULL ORDER BY w.aangemaakt`).all();
    return json(results);
  }
  const verwerkt = actie.match(/^wijzigingen\/([\w-]+)\/verwerkt$/);
  if (verwerkt && methode === "POST") {
    const r = await env.DB.prepare("UPDATE wijzigingen SET verwerkt = ? WHERE id = ? AND verwerkt IS NULL")
      .bind(new Date().toISOString(), verwerkt[1]).run();
    if (r.meta.changes !== 1) throw new Fout(404, "Die wijziging staat niet (meer) open.");
    return json({ ok: true });
  }

  if (actie === "export.csv" && methode === "GET") {
    const { diensten } = await overzicht(env);
    const rijen = [["Datum", "Dag", "Soort", "Van", "Tot", "Feestdag", "Naam", "Relatie", "E-mail", "Adres", "Pakket"]];
    for (const d of diensten) {
      rijen.push([d.datum, kortDatum(d.datum).split(" ")[0], d.soort === "weekend" ? "weekend/feestdag" : "doordeweeks",
        d.van, d.tot, d.feestdag ?? "", d.naam ?? "", d.relatie ?? "", d.emails ?? "", adresTekst(d), d.pakket ?? ""]);
    }
    // Puntkomma en BOM: dan opent Nederlandse Excel het direct goed.
    const csv = "﻿" + rijen.map((r) => r.map(csvVeld).join(";")).join("\r\n") + "\r\n";
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="diensten-${SEIZOEN}.csv"`,
      },
    });
  }

  if (methode !== "POST") throw new Fout(404, "Onbekende route.");
  const body = await request.json().catch(() => ({}));

  if (actie === "boek") {
    // Inschrijven namens een lid, ook als dat lid geen mailadres heeft.
    const rel = await zoekRelatie(env, String(body.relatie ?? ""));
    if (!rel) throw new Fout(400, "Dat lid staat niet in de ledenlijst.");
    return json(await boek(env, rel, body.pakket, body.datums, nu, gebruiker.email));
  }

  if (actie === "annuleer") {
    const relatie = String(body.relatie ?? "");
    if (!(await inschrijvingVan(env, relatie))) throw new Fout(404, "Dit lid heeft geen inschrijving.");
    return json({ ok: true, mail: await annuleer(env, relatie, "De inschrijving is geannuleerd door de vereniging.") });
  }

  if (actie === "verplaats") {
    const { van, naar } = body;
    const rij = await env.DB.prepare("SELECT relatie FROM diensten WHERE datum = ?").bind(van).first();
    if (!rij) throw new Fout(400, `${van} is niet geboekt.`);
    if (!dienstOp.has(naar)) throw new Fout(400, `${naar} is geen dienst in dit seizoen.`);
    if (!zelfdeSoort(van, naar, config)) throw new Fout(400, "Verplaatsen kan alleen naar dezelfde soort dienst (weekend/feestdag of doordeweeks), anders klopt het pakket niet meer.");
    try {
      await env.DB.prepare("UPDATE diensten SET datum = ? WHERE datum = ?").bind(naar, van).run();
    } catch {
      throw new Fout(409, `${kortDatum(naar)} is al bezet. Gebruik ruilen.`);
    }
    await vervalVerzoeken(env, [van]);
    return json({ ok: true, mail: await bevestig(env, rij.relatie, `Je dienst van ${kortDatum(van)} is verplaatst naar ${kortDatum(naar)}.`) });
  }

  if (actie === "wissel") {
    const { a, b } = body;
    const ra = await env.DB.prepare("SELECT relatie FROM diensten WHERE datum = ?").bind(a).first();
    const rb = await env.DB.prepare("SELECT relatie FROM diensten WHERE datum = ?").bind(b).first();
    if (!ra || !rb) throw new Fout(400, "Beide data moeten geboekt zijn. Voor een vrije datum gebruik je verplaatsen.");
    if (ra.relatie === rb.relatie) throw new Fout(400, "Beide diensten zijn van hetzelfde lid.");
    if (!zelfdeSoort(a, b, config)) throw new Fout(400, "Ruilen kan alleen tussen diensten van dezelfde soort.");
    await env.DB.batch([
      env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ?").bind(rb.relatie, a),
      env.DB.prepare("UPDATE diensten SET relatie = ? WHERE datum = ?").bind(ra.relatie, b),
    ]);
    await vervalVerzoeken(env, [a, b]);
    const mails = [
      await bevestig(env, ra.relatie, `Je dienst van ${kortDatum(a)} is geruild voor ${kortDatum(b)}.`),
      await bevestig(env, rb.relatie, `Je dienst van ${kortDatum(b)} is geruild voor ${kortDatum(a)}.`),
    ];
    return json({ ok: true, mail: mails.find((m) => m !== "verstuurd") ?? "verstuurd" });
  }

  throw new Fout(404, "Onbekende route.");
}
