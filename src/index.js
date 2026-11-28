// Worker: API voor de dienstenrooster. De statische pagina's in public/ worden
// door Cloudflare zelf geserveerd; alleen /api/* komt hier binnen.

import config from "../seizoen.json";
import {
  controleerKeuze, dienstDagen, kortDatum, magZelfWijzigen, vandaag, zelfdeSoort, zoekPakket,
} from "../public/regels.js";
import { dienstenTekst, maakIcs, stuurMail } from "./mail.js";

const SEIZOEN = config.jaar;
const LINK_MINUTEN = 60;
const SESSIE_DAGEN = 30;
const MAX_LINKS_PER_KWARTIER = 3;

class Fout extends Error {
  constructor(status, bericht) { super(bericht); this.status = status; }
}

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", ...headers } });

export default {
  async fetch(request, env) {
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

  const gebruiker = await haalGebruiker(request, env);
  if (!gebruiker) throw new Fout(401, "Je bent niet ingelogd.");

  if (pad === "/api/ik" && methode === "GET") return json(await mijnStand(env, gebruiker, nu));
  if (pad === "/api/diensten" && methode === "GET") return json(await vrijeDiensten(env, nu));
  if (pad === "/api/boek" && methode === "POST") {
    const { pakket, datums } = await request.json();
    const lid = await zoekLid(env, gebruiker.email);
    if (!lid) throw new Fout(403, "Alleen leden kunnen diensten boeken.");
    if (nu < config.inschrijvingOpen) throw new Fout(403, `De inschrijving opent op ${kortDatum(config.inschrijvingOpen)}.`);
    return json(await boek(env, lid, pakket, datums, nu));
  }
  if (pad === "/api/annuleer" && methode === "POST") {
    const datums = await datumsVan(env, gebruiker.email);
    if (!datums.length) throw new Fout(404, "Je hebt geen inschrijving.");
    if (!magZelfWijzigen(datums, nu, config)) {
      throw new Fout(403, `Annuleren kan tot ${config.wijzigenTotDagenVooraf} dagen voor je eerste dienst. Neem contact op met ${config.contact}.`);
    }
    await annuleer(env, gebruiker.email, "Je hebt je inschrijving geannuleerd.");
    return json({ ok: true });
  }

  if (pad.startsWith("/api/beheer/")) {
    if (!gebruiker.beheerder) throw new Fout(403, "Alleen voor de havencommissie.");
    return beheer(request, env, pad.slice("/api/beheer/".length), methode, nu);
  }
  throw new Fout(404, "Onbekende route.");
}

// ---------- tijd en config ----------

function vandaagVoor(env) {
  // TEST_VANDAAG staat alleen in .dev.vars, om lokaal een datum te kunnen spelen.
  return env.TEST_VANDAAG || vandaag();
}

function publiekeConfig(nu) {
  const { jaar, seizoen, tijden, pakketten, inschrijvingOpen, wijzigenTotDagenVooraf, contact } = config;
  return { jaar, seizoen, tijden, pakketten, inschrijvingOpen, wijzigenTotDagenVooraf, contact, vandaag: nu };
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
const isBeheerder = (email) => config.beheerders.map(normaal).includes(email);

async function zoekLid(env, email) {
  return env.DB.prepare("SELECT email, naam FROM leden WHERE email = ?").bind(email).first();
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
    aan: email,
    onderwerp: "Inloggen dienstenrooster ZV de Lek",
    tekst: `Hallo ${lid?.naam ?? ""},\n\nMet deze link log je in op het dienstenrooster van ZV de Lek. De link werkt ${LINK_MINUTEN} minuten.\n\n${link}\n\nHeb je dit niet aangevraagd? Dan kun je deze mail negeren.\n\nHavencommissie ZV de Lek`,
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

  const sessie = nieuwToken();
  await env.DB.prepare("INSERT INTO sessies (hash, email, verloopt) VALUES (?, ?, ?)")
    .bind(await sha256(sessie), rij.email, Date.now() + SESSIE_DAGEN * 86400000).run();
  return new Response(null, {
    status: 302,
    headers: {
      Location: "/",
      "Set-Cookie": `sessie=${sessie}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSIE_DAGEN * 86400}`,
    },
  });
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
  return { email: rij.email, naam: lid?.naam ?? rij.email, lid: !!lid, beheerder };
}

async function logUit(request, env) {
  const token = sessieToken(request);
  if (token) await env.DB.prepare("DELETE FROM sessies WHERE hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": "sessie=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0" });
}

// ---------- boeken ----------

async function datumsVan(env, email) {
  const { results } = await env.DB.prepare("SELECT datum FROM diensten WHERE seizoen = ? AND email = ? ORDER BY datum")
    .bind(SEIZOEN, email).all();
  return results.map((r) => r.datum);
}

async function bezetteDatums(env) {
  const { results } = await env.DB.prepare("SELECT datum FROM diensten WHERE seizoen = ?").bind(SEIZOEN).all();
  return new Set(results.map((r) => r.datum));
}

async function mijnStand(env, gebruiker, nu) {
  const inschrijving = await env.DB.prepare("SELECT pakket FROM inschrijvingen WHERE seizoen = ? AND email = ?")
    .bind(SEIZOEN, gebruiker.email).first();
  const datums = inschrijving ? await datumsVan(env, gebruiker.email) : [];
  return {
    ...gebruiker,
    inschrijving: inschrijving ? { pakket: inschrijving.pakket, diensten: datums.map((d) => dienstOp.get(d)) } : null,
    magWijzigen: magZelfWijzigen(datums, nu, config),
  };
}

async function vrijeDiensten(env, nu) {
  const bezet = await bezetteDatums(env);
  return dienstDagen(config).filter((d) => d.datum > nu && !bezet.has(d.datum));
}

async function boek(env, lid, pakket, datums, nu) {
  const controle = controleerKeuze(pakket, datums, config, { bezet: await bezetteDatums(env), vandaag: nu });
  if (!controle.ok) throw new Fout(400, controle.fouten.join(" "));

  // De batch is één transactie: de primaire sleutels voorkomen dat twee leden
  // tegelijk dezelfde dag krijgen, of dat een lid twee pakketten boekt.
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO inschrijvingen (seizoen, email, naam, pakket, aangemaakt) VALUES (?, ?, ?, ?, ?)")
        .bind(SEIZOEN, lid.email, lid.naam, pakket, new Date().toISOString()),
      ...datums.map((d) => env.DB.prepare("INSERT INTO diensten (datum, seizoen, email) VALUES (?, ?, ?)").bind(d, SEIZOEN, lid.email)),
    ]);
  } catch (e) {
    const al = await env.DB.prepare("SELECT 1 FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, lid.email).first();
    if (al) throw new Fout(409, "Je hebt dit seizoen al een pakket gekozen.");
    throw new Fout(409, "Een of meer data zijn net door iemand anders gekozen. Kies opnieuw.");
  }
  const mailFout = await bevestig(env, lid.email, lid.naam, `Je bent ingeschreven met pakket ${pakket}: ${zoekPakket(pakket, config).naam}.`);
  return { ok: true, mailFout };
}

/** Stuur het lid zijn actuele diensten. Geeft true terug als de mail mislukte. */
async function bevestig(env, email, naam, inleiding) {
  const diensten = (await datumsVan(env, email)).map((d) => dienstOp.get(d));
  const tekst = diensten.length
    ? `Hallo ${naam},\n\n${inleiding}\n\nJe diensten in ${SEIZOEN}:\n${dienstenTekst(diensten)}\n\nIn de bijlage staan ze als agendabestand. Wijzigen of annuleren kan tot ${config.wijzigenTotDagenVooraf} dagen voor je eerste dienst via het dienstenrooster; daarna via ${config.contact}.\n\nHavencommissie ZV de Lek`
    : `Hallo ${naam},\n\n${inleiding}\n\nJe hebt nu geen diensten in ${SEIZOEN}. Vergeet niet opnieuw een pakket te kiezen.\n\nHavencommissie ZV de Lek`;
  try {
    await stuurMail(env, {
      aan: email,
      onderwerp: `Je havendiensten ${SEIZOEN} - ZV de Lek`,
      tekst,
      bijlage: diensten.length ? { naam: "havendiensten.ics", type: "text/calendar", inhoud: maakIcs(diensten, config) } : null,
    });
    return false;
  } catch (e) {
    console.error(e);
    return true;
  }
}

async function annuleer(env, email, inleiding) {
  const naam = (await env.DB.prepare("SELECT naam FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, email).first("naam")) ?? email;
  await env.DB.batch([
    env.DB.prepare("DELETE FROM diensten WHERE seizoen = ? AND email = ?").bind(SEIZOEN, email),
    env.DB.prepare("DELETE FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, email),
  ]);
  await bevestig(env, email, naam, inleiding);
}

// ---------- havencommissie ----------

async function overzicht(env) {
  const { results } = await env.DB.prepare(
    `SELECT d.datum, d.email, i.naam, i.pakket FROM diensten d
     LEFT JOIN inschrijvingen i ON i.seizoen = d.seizoen AND i.email = d.email
     WHERE d.seizoen = ?`).bind(SEIZOEN).all();
  const geboekt = new Map(results.map((r) => [r.datum, r]));
  const diensten = dienstDagen(config).map((d) => ({ ...d, ...(geboekt.get(d.datum) ?? {}) }));
  const { results: zonder } = await env.DB.prepare(
    `SELECT l.email, l.naam FROM leden l
     WHERE NOT EXISTS (SELECT 1 FROM inschrijvingen i WHERE i.seizoen = ? AND i.email = l.email)
     ORDER BY l.naam`).bind(SEIZOEN).all();
  return { seizoen: SEIZOEN, diensten, nietIngeschreven: zonder };
}

function csvVeld(v) {
  const s = String(v ?? "");
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function beheer(request, env, actie, methode, nu) {
  if (actie === "overzicht" && methode === "GET") return json(await overzicht(env));

  if (actie === "export.csv" && methode === "GET") {
    const { diensten } = await overzicht(env);
    const rijen = [["Datum", "Dag", "Soort", "Van", "Tot", "Feestdag", "Naam", "E-mail", "Pakket"]];
    for (const d of diensten) {
      rijen.push([d.datum, kortDatum(d.datum).split(" ")[0], d.soort === "weekend" ? "weekend/feestdag" : "doordeweeks",
        d.van, d.tot, d.feestdag ?? "", d.naam ?? "", d.email ?? "", d.pakket ?? ""]);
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
    // Inschrijven namens een lid (bijvoorbeeld iemand zonder computer).
    const lid = await zoekLid(env, normaal(body.email));
    if (!lid) throw new Fout(400, "Dat adres staat niet in de ledenlijst.");
    return json(await boek(env, lid, body.pakket, body.datums, nu));
  }

  if (actie === "annuleer") {
    const email = normaal(body.email);
    const al = await env.DB.prepare("SELECT 1 FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, email).first();
    if (!al) throw new Fout(404, "Dit lid heeft geen inschrijving.");
    await annuleer(env, email, "De havencommissie heeft je inschrijving geannuleerd.");
    return json({ ok: true });
  }

  if (actie === "verplaats") {
    const { van, naar } = body;
    const rij = await env.DB.prepare("SELECT email FROM diensten WHERE datum = ?").bind(van).first();
    if (!rij) throw new Fout(400, `${van} is niet geboekt.`);
    if (!dienstOp.has(naar)) throw new Fout(400, `${naar} is geen dienst in dit seizoen.`);
    if (!zelfdeSoort(van, naar, config)) throw new Fout(400, "Verplaatsen kan alleen naar dezelfde soort dienst (weekend/feestdag of doordeweeks), anders klopt het pakket niet meer.");
    try {
      await env.DB.prepare("UPDATE diensten SET datum = ? WHERE datum = ?").bind(naar, van).run();
    } catch {
      throw new Fout(409, `${kortDatum(naar)} is al bezet. Gebruik wisselen.`);
    }
    const naam = await env.DB.prepare("SELECT naam FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, rij.email).first("naam");
    const mailFout = await bevestig(env, rij.email, naam ?? rij.email, `De havencommissie heeft je dienst van ${kortDatum(van)} verplaatst naar ${kortDatum(naar)}.`);
    return json({ ok: true, mailFout });
  }

  if (actie === "wissel") {
    const { a, b } = body;
    const ra = await env.DB.prepare("SELECT email FROM diensten WHERE datum = ?").bind(a).first();
    const rb = await env.DB.prepare("SELECT email FROM diensten WHERE datum = ?").bind(b).first();
    if (!ra || !rb) throw new Fout(400, "Beide data moeten geboekt zijn. Voor een vrije datum gebruik je verplaatsen.");
    if (ra.email === rb.email) throw new Fout(400, "Beide diensten zijn van hetzelfde lid.");
    if (!zelfdeSoort(a, b, config)) throw new Fout(400, "Wisselen kan alleen tussen diensten van dezelfde soort.");
    await env.DB.batch([
      env.DB.prepare("UPDATE diensten SET email = ? WHERE datum = ?").bind(rb.email, a),
      env.DB.prepare("UPDATE diensten SET email = ? WHERE datum = ?").bind(ra.email, b),
    ]);
    let mailFout = false;
    for (const [email, oud, nieuw] of [[ra.email, a, b], [rb.email, b, a]]) {
      const naam = await env.DB.prepare("SELECT naam FROM inschrijvingen WHERE seizoen = ? AND email = ?").bind(SEIZOEN, email).first("naam");
      if (await bevestig(env, email, naam ?? email, `De havencommissie heeft je dienst van ${kortDatum(oud)} geruild voor ${kortDatum(nieuw)}.`)) mailFout = true;
    }
    return json({ ok: true, mailFout });
  }

  throw new Fout(404, "Onbekende route.");
}
