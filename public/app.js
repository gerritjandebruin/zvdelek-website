import { controleerKeuze, kortDatum, ruilFout, telKeuze, zoekPakket } from "./regels.js";
import { controleerAdres, mailFout, naamFout } from "./gegevens.js";
import { vraagBevestiging } from "./bevestig.js";

const $ = (id) => document.getElementById(id);
const toon = (id, aan = true) => { $(id).hidden = !aan; };

export async function api(pad, opties = {}) {
  const res = await fetch(pad, {
    ...opties,
    headers: { "Content-Type": "application/json", ...(opties.headers ?? {}) },
    body: opties.body ? JSON.stringify(opties.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.fout ?? `Fout ${res.status}`), { status: res.status });
  return data;
}

function melding(tekst, soort = "ok") {
  const el = $("melding");
  el.innerHTML = "";
  if (!tekst) return;
  const div = document.createElement("div");
  div.className = `melding ${soort}`;
  div.textContent = tekst;
  el.append(div);
  div.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

const MAANDNAMEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const soortNaam = { weekend: "weekend- of feestdag", doordeweeks: "doordeweekse avond" };

let config;
let gekozen = new Set();
let vrij = [];
let rooster = [];
let roosterMaand;

const WEEKDAGEN = ["ma", "di", "wo", "do", "vr", "za", "zo"];
const maandVan = (datum) => datum.slice(0, 7);
const maandNaam = (maand) => `${MAANDNAMEN[Number(maand.slice(5)) - 1]} ${maand.slice(0, 4)}`;
const seizoensMaanden = () => [...new Set(rooster.map((d) => maandVan(d.datum)))];

/** De maand waarmee de agenda opent: die van de eerste dienst die nog moet komen. */
function beginMaand() {
  const eerst = rooster.find((d) => d.datum > config.vandaag) ?? rooster[0];
  return eerst ? maandVan(eerst.datum) : maandVan(config.seizoen.van);
}

/**
 * Een maandagenda (ma t/m zo) met vorige/volgende-knoppen. vulCel(cel, datum, dienst)
 * vult de cel van elke dag; dienst is undefined op dagen zonder dienst.
 */
function agenda(houder, maand, zetMaand, vulCel) {
  const maanden = seizoensMaanden();
  const i = maanden.indexOf(maand);
  houder.innerHTML = "";
  const kop = document.createElement("div");
  kop.className = "agendakop";
  const knop = (tekst, label, doel) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "licht";
    b.textContent = tekst;
    b.setAttribute("aria-label", label);
    b.disabled = !doel;
    b.addEventListener("click", () => zetMaand(doel));
    return b;
  };
  const titel = document.createElement("h3");
  titel.textContent = maandNaam(maand);
  kop.append(knop("‹", "Vorige maand", maanden[i - 1]), titel, knop("›", "Volgende maand", maanden[i + 1]));

  const raster = document.createElement("div");
  raster.className = "agenda";
  for (const w of WEEKDAGEN) {
    const th = document.createElement("div");
    th.className = "weekdag";
    th.textContent = w;
    raster.append(th);
  }
  const eerste = new Date(`${maand}-01T12:00:00Z`);
  const cellen = [];
  for (let k = 0; k < (eerste.getUTCDay() + 6) % 7; k++) cellen.push([Object.assign(document.createElement("div"), { className: "cel leeg" })]);
  const dagenInMaand = new Date(Date.UTC(eerste.getUTCFullYear(), eerste.getUTCMonth() + 1, 0)).getUTCDate();
  const perDatum = new Map(rooster.map((d) => [d.datum, d]));
  for (let dag = 1; dag <= dagenInMaand; dag++) {
    const datum = `${maand}-${String(dag).padStart(2, "0")}`;
    const d = perDatum.get(datum);
    const cel = document.createElement("div");
    cel.className = `cel ${d ? d.soort : "geen"}${datum === config.vandaag ? " vandaag" : ""}${datum <= config.vandaag ? " voorbij" : ""}`;
    const nr = document.createElement("span");
    nr.className = "nr";
    nr.textContent = dag;
    cel.append(nr);
    if (d?.feestdag) cel.append(Object.assign(document.createElement("span"), { className: "feest", textContent: d.feestdag }));
    vulCel(cel, datum, d);
    cellen.push([cel, d]);
  }
  // Weken helemaal buiten het seizoen laten we weg.
  for (let w = 0; w < cellen.length; w += 7) {
    const week = cellen.slice(w, w + 7);
    if (week.some(([, d]) => d)) raster.append(...week.map(([cel]) => cel));
  }
  houder.append(kop, raster);
}

/**
 * Teken de agenda. Zonder inschrijving en met een gekozen pakket is het tegelijk de
 * plek waar je je data aantikt; anders is het alleen het rooster.
 */
function tekenRooster() {
  roosterMaand ??= beginMaand();
  const pakket = $("kiezen").hidden ? null : zoekPakket(pakketId(), config);
  const telling = telKeuze([...gekozen], config);
  const vrijeData = new Set(vrij.map((d) => d.datum));
  agenda($("rooster"), roosterMaand, (m) => { roosterMaand = m; tekenRooster(); }, (cel, datum, d) => {
    if (!d) return;
    cel.title = `${kortDatum(datum)}, ${d.van}–${d.tot}: ${d.naam ?? "nog vrij"}`;
    if (pakket && vrijeData.has(datum) && pakket[d.soort] > 0) {
      const knop = document.createElement("button");
      knop.type = "button";
      knop.className = "kies";
      knop.setAttribute("aria-pressed", gekozen.has(datum));
      knop.setAttribute("aria-label", `${kortDatum(datum)}, ${soortNaam[d.soort]} ${d.van}–${d.tot}`);
      knop.disabled = !gekozen.has(datum) && telling[d.soort] >= pakket[d.soort];
      knop.addEventListener("click", () => wisselKeuze(datum));
      cel.classList.add("kiesbaar");
      if (gekozen.has(datum)) cel.classList.add("gekozen");
      cel.append(knop);
      return;
    }
    if (pakket) cel.classList.add("niet");
    if (d.eigen) cel.classList.add("eigen");
    const wie = document.createElement("span");
    wie.className = d.naam ? "wie" : "wie vrij";
    wie.textContent = d.eigen ? "jij" : d.naam ?? "vrij";
    cel.append(wie);
  });
}

async function start() {
  config = await api("/api/config");
  if (config.demo) toonDemoBalk();
  const zoek = new URLSearchParams(location.search);
  if (zoek.get("fout") === "link") melding("Deze link is verlopen of ongeldig. Vraag een nieuwe aan.", "fout");
  if (zoek.get("fout") === "adres") melding(`Dat mailadres is inmiddels al in gebruik. Neem contact op met ${config.contact}.`, "fout");
  if (zoek.get("gegevens") === "bevestigd") melding("Het mailadres is bevestigd en actief. Je bent ermee ingelogd.");
  if (zoek.size) history.replaceState(null, "", "/");
  for (const [soort, t] of [["Weekend en feestdagen", config.tijden.weekend], ["Doordeweeks", config.tijden.doordeweeks]]) {
    $("tijden").append(Object.assign(document.createElement("li"), { textContent: `${soort}: ${t.van}–${t.tot}` }));
  }
  $("uitlegTekst").textContent = "Elk lid draait één pakket diensten per seizoen. Er zijn drie pakketten:";
  $("pakketUitleg").replaceChildren(...config.pakketten.map((p) => {
    const li = document.createElement("li");
    li.append(badge(`Pakket ${p.id}`), " ", p.naam);
    return li;
  }));
  $("uitlegTekst2").textContent = "Kies een pakket en daarna je data; je kunt pas inschrijven als het pakket compleet is. Je krijgt een bevestiging per mail. De tijden:";
  toon("uitleg");
  document.querySelectorAll(".contact").forEach((el) => { el.textContent = config.contact; });

  let ik;
  try {
    ik = await api("/api/ik");
  } catch (e) {
    if (e.status === 401) {
      if (config.demo) await toonDemoLogin();
      return toon("login");
    }
    throw e;
  }
  $("wie").textContent = `Ingelogd als ${ik.naam}` + (ik.relatienaam && ik.relatienaam !== ik.naam ? ` (namens ${ik.relatienaam})` : "");
  toon("voet");
  toon("beheerLink", ik.beheerder);
  await laadRooster();
  await laadRuil();
  if (ik.relatie) await laadGegevens(zoek.get("gegevens") === "bevestigd");

  toon("begunstigerUitleg", ik.type === "Begunstiger");
  if (ik.inschrijving) return toonMijn(ik);
  if (!ik.relatie) return;
  if (config.vandaag < config.inschrijvingOpen) {
    $("dichtTekst").textContent = `De inschrijving voor ${config.jaar} opent op ${kortDatum(config.inschrijvingOpen)}.`;
    return toon("dicht");
  }
  toonKiezen();
}

/** Haal het rooster op; vrij = de data die nog te kiezen zijn. */
async function laadRooster() {
  rooster = await api("/api/diensten");
  vrij = rooster.filter((d) => d.datum > config.vandaag && !d.naam);
  tekenRooster();
  toon("roosterBlok");
}

function mailMelding(mail, basis) {
  if (mail === "mislukt") return `${basis} De bevestigingsmail kon niet worden verstuurd; je data staan hieronder.`;
  return `${basis} Je krijgt een bevestiging per mail.`;
}

function toonMijn(ik) {
  const pakket = zoekPakket(ik.inschrijving.pakket, config);
  $("mijnPakket").replaceChildren(badge(`Pakket ${pakket.id}`), " ", pakket.naam);
  const tbody = $("mijnLijst");
  tbody.innerHTML = "";
  for (const d of ik.inschrijving.diensten) {
    const tr = document.createElement("tr");
    const cel = (inhoud) => { const td = document.createElement("td"); td.append(inhoud); tr.append(td); };
    cel(kortDatum(d.datum) + (d.feestdag ? ` (${d.feestdag})` : ""));
    cel(`${d.van}–${d.tot}`);
    cel(d.datum > config.vandaag ? ruilKeuze(d.datum) : "");
    tbody.append(tr);
  }
  $("wijzigUitleg").textContent = "Kun je een keer niet? Verplaats je dienst naar een vrije datum of vraag een ander lid om te ruilen; dat kan tot de dag zelf, binnen dezelfde soort dienst. "
    + (ik.magWijzigen
      ? `Je hele inschrijving annuleren kan tot ${config.wijzigenTotDagenVooraf} dagen voor je eerste dienst.`
      : `Annuleren kan nu alleen nog via ${config.contact}.`);
  toon("annuleer", ik.magWijzigen);
  toon("mijn");
}

/** Keuzelijst bij een eigen dienst: verplaatsen naar een vrije datum of ruilen met een ander lid. */
function ruilKeuze(mijn) {
  const span = document.createElement("span");
  span.className = "ruil";
  const select = document.createElement("select");
  const optie = (parent, waarde, tekst) => {
    const o = document.createElement("option");
    o.value = waarde;
    o.textContent = tekst;
    parent.append(o);
  };
  optie(select, "", "Ruilen of verplaatsen…");
  const kan = rooster.filter((d) => !d.eigen && !ruilFout(mijn, d.datum, config, config.vandaag));
  const groepVrij = document.createElement("optgroup");
  groepVrij.label = "Verplaatsen naar een vrije datum";
  const groepRuil = document.createElement("optgroup");
  groepRuil.label = "Ruilen met";
  for (const d of kan) {
    if (d.naam) optie(groepRuil, `ruil:${d.datum}`, `${kortDatum(d.datum)}: ${d.naam}`);
    else optie(groepVrij, `vrij:${d.datum}`, kortDatum(d.datum));
  }
  select.append(groepVrij, groepRuil);
  const knop = document.createElement("button");
  knop.className = "licht";
  knop.textContent = "Doen";
  knop.addEventListener("click", async () => {
    const [soort, datum] = select.value.split(":");
    if (!datum) return;
    try {
      if (soort === "vrij") {
        const r = await api("/api/verplaats", { method: "POST", body: { van: mijn, naar: datum } });
        melding(mailMelding(r.mail, `Je dienst van ${kortDatum(mijn)} is verplaatst naar ${kortDatum(datum)}.`));
      } else {
        await api("/api/ruil", { method: "POST", body: { mijn, jouw: datum } });
        const naam = rooster.find((d) => d.datum === datum)?.naam;
        melding(`Ruilverzoek verstuurd: ${naam} krijgt een mail en kan het online accepteren. Tot die tijd blijft je dienst staan.`);
      }
      await herlaad();
    } catch (e) { melding(e.message, "fout"); }
  });
  span.append(select, " ", knop);
  return span;
}

async function laadRuil() {
  const { ontvangen, verstuurd } = await api("/api/ruil");
  const lijst = $("ruilLijst");
  lijst.innerHTML = "";
  const kop = (tekst) => lijst.append(Object.assign(document.createElement("h3"), { textContent: tekst }));
  const regel = (tekst, ...knoppen) => {
    const div = document.createElement("div");
    div.className = "ruilregel";
    div.append(Object.assign(document.createElement("span"), { textContent: tekst }), acties(...knoppen));
    lijst.append(div);
  };
  const beantwoord = (id, actie, ok) => async () => {
    try {
      await api(`/api/ruil/${id}/${actie}`, { method: "POST" });
      melding(ok);
      await herlaad();
    } catch (e) { melding(e.message, "fout"); await herlaad(); }
  };
  if (ontvangen.length) kop("Jouw antwoord nodig");
  for (const v of ontvangen) {
    regel(`${v.naam} wil ruilen: jij neemt ${kortDatum(v.hunDatum)} over, ${v.naam} neemt jouw ${kortDatum(v.jouwDatum)}.`,
      iconKnop("vink", "Accepteren", "", beantwoord(v.id, "accepteer", "De ruil is rond. Jullie krijgen allebei een mail met de nieuwe data.")),
      iconKnop("kruis", "Afwijzen", "licht", beantwoord(v.id, "afwijzen", `Afgewezen; ${v.naam} krijgt een mail.`)));
  }
  if (verstuurd.length) kop("Wacht op antwoord");
  for (const v of verstuurd) {
    regel(`Je hebt ${v.naam} gevraagd jouw ${kortDatum(v.jouwDatum)} te ruilen voor ${kortDatum(v.hunDatum)}.`,
      iconKnop("prullenbak", "Verzoek intrekken", "licht", beantwoord(v.id, "intrekken", "Ruilverzoek ingetrokken.")));
  }
  toon("ruilBlok", ontvangen.length + verstuurd.length > 0);
}

async function herlaad() {
  await laadRooster();
  await laadRuil();
  const ik = await api("/api/ik");
  if (ik.inschrijving) toonMijn(ik);
}

function toonKiezen() {
  const blok = $("pakketten");
  blok.innerHTML = "";
  for (const p of config.pakketten) {
    const label = document.createElement("label");
    label.className = "pakket";
    label.innerHTML = `<input type="radio" name="pakket"> <span class="badge"></span><span class="pakketnaam"></span>`;
    label.querySelector(".badge").textContent = `Pakket ${p.id}`;
    label.querySelector(".pakketnaam").textContent = p.naam;
    const input = label.querySelector("input");
    input.value = p.id;
    input.addEventListener("change", () => { gekozen = new Set(); tekenKalender(); });
    blok.append(label);
  }
  toonKiesmodus(true);
}

function toonKiesmodus(aan) {
  toon("kiezen", aan);
  $("roosterKop").textContent = aan ? "Kies je pakket en je data" : "Rooster";
  tekenKalender();
}

function wisselKeuze(datum) {
  gekozen.has(datum) ? gekozen.delete(datum) : gekozen.add(datum);
  tekenKalender();
}

const pakketId = () => document.querySelector("input[name=pakket]:checked")?.value;

/** Werk teller, gekozen data en agenda bij na een keuze. */
function tekenKalender() {
  const pakket = $("kiezen").hidden ? null : zoekPakket(pakketId(), config);
  toon("tellerBlok", !!pakket);
  toon("legendaKies", !!pakket);
  tekenRooster();
  if (!pakket) return;
  const telling = telKeuze([...gekozen], config);

  const lijst = $("gekozenLijst");
  lijst.innerHTML = "";
  for (const datum of [...gekozen].sort()) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = `${kortDatum(datum)} ✕`;
    chip.setAttribute("aria-label", `${kortDatum(datum)} weghalen`);
    chip.addEventListener("click", () => wisselKeuze(datum));
    lijst.append(chip);
  }

  const delen = ["weekend", "doordeweeks"].filter((s) => pakket[s] > 0).map((s) => {
    const klaar = telling[s] === pakket[s];
    return `<b class="${klaar ? "klaar" : ""}">${telling[s]} van ${pakket[s]}</b> ${s === "weekend" ? "weekend/feestdag" : "doordeweeks"}`;
  });
  $("teller").innerHTML = delen.join(" · ");
  $("bevestig").disabled = !controleerKeuze(pakket.id, [...gekozen], config).ok;
}

$("bevestig").addEventListener("click", async () => {
  $("bevestig").disabled = true;
  try {
    const r = await api("/api/boek", { method: "POST", body: { pakket: pakketId(), datums: [...gekozen].sort() } });
    melding(mailMelding(r.mail, "Je bent ingeschreven."));
    toonKiesmodus(false);
    await laadRooster();
    toonMijn(await api("/api/ik"));
  } catch (e) {
    melding(e.message, "fout");
    await laadRooster();
    gekozen = new Set([...gekozen].filter((d) => vrij.some((v) => v.datum === d)));
    tekenKalender();
  }
});

$("annuleer").addEventListener("click", () => vraagBevestiging($("annuleer"),
  "Je hele inschrijving annuleren? Je data komen dan vrij voor anderen.", "Ja, annuleren", async () => {
  try {
    await api("/api/annuleer", { method: "POST" });
    melding("Je inschrijving is geannuleerd. Kies hieronder opnieuw.");
    toon("mijn", false);
    gekozen = new Set();
    await laadRooster();
    toonKiezen();
  } catch (e) { melding(e.message, "fout"); }
}));

$("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    const r = await api("/api/login", { method: "POST", body: { email: $("email").value } });
    melding(r.bericht);
  } catch (e) { melding(e.message, "fout"); }
});

// ---------- mijn gegevens ----------
// Alles staat als readonly-veld; Wijzig maakt dezelfde velden bewerkbaar.

async function laadGegevens(openen = false) {
  const g = await api("/api/gegevens");

  $("contactLijst").replaceChildren(...g.contacten.map(contactRij));
  $("wachtLijst").replaceChildren(...g.wachtend.map((w) => Object.assign(document.createElement("p"), {
    className: "klein",
    textContent: `Wacht op bevestiging: ${w.nieuw_email}` + (w.oud_email ? ` (in plaats van ${w.oud_email})` : ` (${w.naam})`)
      + ". Klik op de link in de mail aan dat adres.",
  })));

  $("adresVelden").replaceChildren(adresRij(g.adres));

  const wie = `${g.relatienaam} (${g.relatie})`;
  $("lidVelden").replaceChildren(veldrij(
    veld("Soort lidmaatschap", typeNaam(g.type))[0],
    acties(meldKnop(`Lidmaatschap klopt niet: ${wie}`,
      `Volgens het dienstenrooster is mijn lidmaatschap: ${typeNaam(g.type).toLowerCase()}.\n\nDat klopt niet, het moet zijn: `)),
  ));

  // "Bootnaam: ligplaats B07", "Bootnaam: op de wachtlijst" of "Bootnaam: buiten de haven"
  const schepen = g.schepen.map((s) => {
    const [boot, waar = ""] = s.split(/: (?=[^:]*$)/);
    return { boot, plek: waar.match(/^ligplaats (.+)$/)?.[1] ?? (waar === "op de wachtlijst" ? "wachtlijst" : waar) };
  });
  if (!schepen.length) schepen.push({ boot: "geen boot bekend", plek: "" });
  const schipMeld = meldKnop(`Boot of ligplaats klopt niet: ${wie}`,
    `Volgens het dienstenrooster:\n${(g.schepen.length ? g.schepen : ["geen boot bekend"]).map((s) => `- ${s}`).join("\n")}\n\nDat klopt niet, het moet zijn: `);
  $("schepenVelden").replaceChildren(...schepen.map((s, i) => veldrij(
    veld("Boot", s.boot)[0],
    veld("Ligplaats", s.plek, { breed: "smal" })[0],
    acties(i === 0 ? schipMeld : null),
  )));

  if (openen) $("gegevensDetails").open = true;
  toon("gegevens");
}

const TYPENAMEN = { Lid: "Lid met ligplaats" };
const typeNaam = (type) => TYPENAMEN[type] ?? (type || "Onbekend");

/** Een blauwe badge, zoals bij het pakket. */
function badge(tekst, soort = "") {
  return Object.assign(document.createElement("span"), { className: `badge ${soort}`.trim(), textContent: tekst });
}

const mailtoLink = (onderwerp, tekst) =>
  `mailto:${config.ledenadministratie}?subject=${encodeURIComponent(onderwerp)}&body=${encodeURIComponent(tekst)}`;

function meldKnop(onderwerp, tekst) {
  return Object.assign(document.createElement("a"), { className: "knop licht", href: mailtoLink(onderwerp, tekst), textContent: "Klopt niet" });
}

// Eenvoudige lijniconen (24x24, kleur volgt de tekst).
const ICONEN = {
  potlood: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  vink: '<path d="M20 6 9 17l-5-5"/>',
  kruis: '<path d="M18 6 6 18M6 6l12 12"/>',
  prullenbak: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>',
};

/** Knop met alleen een icoon; het label staat in aria-label en als tooltip. */
function iconKnop(icoon, label, klasse, actie) {
  const b = knop("", `icoon ${klasse}`.trim(), actie);
  b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONEN[icoon]}</svg>`;
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
}

function knop(tekst, klasse, actie) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = tekst;
  if (klasse) b.className = klasse;
  b.addEventListener("click", actie);
  return b;
}

/** Een gelabeld veld, standaard readonly. Geeft [label, input]. */
function veld(label, waarde, { type = "text", breed = "", autocomplete = "off" } = {}) {
  const l = document.createElement("label");
  l.className = `veld ${breed}`.trim();
  const input = Object.assign(document.createElement("input"), { type, value: waarde ?? "", readOnly: true, autocomplete });
  l.append(label, input);
  return [l, input];
}

function veldrij(...delen) {
  const div = document.createElement("div");
  div.className = "veldrij";
  div.append(...delen);
  return div;
}

function acties(...knoppen) {
  const span = document.createElement("span");
  span.className = "acties";
  span.append(...knoppen.filter(Boolean));
  return span;
}

/**
 * Wijzig-knoppen voor een groep velden: Wijzig maakt ze bewerkbaar, Annuleren zet
 * de oude waarden terug, Opslaan roept `bewaar` aan. Extra knoppen (Weghalen)
 * verdwijnen tijdens het bewerken.
 */
function bewerkKnoppen(inputs, bewaar, ...extra) {
  const oud = inputs.map((i) => i.value);
  const zet = (aan) => {
    for (const i of inputs) i.readOnly = !aan;
    wijzig.hidden = aan;
    for (const e of extra) e.hidden = aan;
    opslaan.hidden = annuleer.hidden = !aan;
    if (aan) inputs[0].focus();
  };
  const wijzig = iconKnop("potlood", "Wijzigen", "licht", () => zet(true));
  const opslaan = iconKnop("vink", "Opslaan", "", async () => {
    try {
      await bewaar();
      await laadGegevens();
    } catch (e) { melding(e.message, "fout"); }
  });
  const annuleer = iconKnop("kruis", "Annuleren", "licht", () => {
    inputs.forEach((i, n) => { i.value = oud[n]; });
    zet(false);
  });
  zet(false);
  return acties(wijzig, ...extra, opslaan, annuleer);
}

function contactRij(c) {
  const [lNaam, naam] = veld(c.ik ? "Naam (jij)" : "Naam", c.naam);
  const [lMail, mail] = veld("E-mail", c.email, { type: "email" });
  // Telefoon blijft altijd readonly: die wijzigt het lid in Socie.
  const [lTel] = veld("Telefoon", c.telefoon || "onbekend", { type: "tel", breed: "tel" });
  lTel.title = "Je telefoonnummer wijzig je in Socie.";
  const weg = c.ik ? null : iconKnop("prullenbak", "Weghalen", "licht", () => vraagBevestiging(weg,
    `${c.email} weghalen? Met dit adres kan dan niet meer worden ingelogd.`, "Ja, weghalen", async () => {
      try {
        await api("/api/gegevens/verwijder", { method: "POST", body: { email: c.email } });
        melding(`${c.email} is weggehaald.`);
        await laadGegevens();
      } catch (e) { melding(e.message, "fout"); }
    }, weg.closest(".veldrij")));
  const knoppen = bewerkKnoppen([naam, mail], async () => {
    const fout = naamFout(naam.value) ?? mailFout(mail.value);
    if (fout) throw new Error(fout);
    const berichten = [];
    let demoLink;
    if (naam.value.trim() !== c.naam) {
      await api("/api/gegevens/naam", { method: "POST", body: { email: c.email, naam: naam.value } });
      berichten.push("De naam is gewijzigd.");
    }
    if (mail.value.trim().toLowerCase() !== c.email) {
      const r = await api("/api/gegevens/mail", { method: "POST", body: { oud: c.email, nieuw: mail.value } });
      berichten.push(r.bericht + ` Tot die tijd blijft ${c.email} werken.`);
      demoLink = r.demoLink;
    }
    melding(berichten.join(" ") || "Er is niets gewijzigd.");
    if (demoLink) toonDemoLink(demoLink);
  }, ...(weg ? [weg] : []));
  return veldrij(lNaam, lMail, lTel, knoppen);
}

function adresRij(adres) {
  const velden = [
    veld("Straat", adres.straat, { autocomplete: "address-line1" }),
    veld("Huisnummer", adres.huisnummer, { breed: "smal" }),
    veld("Postcode", adres.postcode, { breed: "smal", autocomplete: "postal-code" }),
    veld("Plaats", adres.plaats, { autocomplete: "address-level2" }),
  ];
  const [straat, huisnummer, postcode, plaats] = velden.map(([, i]) => i);
  const knoppen = bewerkKnoppen([straat, huisnummer, postcode, plaats], async () => {
    const invoer = { straat: straat.value, huisnummer: huisnummer.value, postcode: postcode.value, plaats: plaats.value };
    const { fouten } = controleerAdres(invoer);
    if (fouten.length) throw new Error(fouten.join(" "));
    const r = await api("/api/gegevens/adres", { method: "POST", body: invoer });
    melding(r.ongewijzigd ? "Het adres was al zo." : "Je adres is opgeslagen.");
  });
  return veldrij(...velden.map(([l]) => l), knoppen);
}

$("partnerKnop").addEventListener("click", () => {
  toon("partnerForm");
  toon("partnerKnop", false);
  $("partnerNaam").focus();
});

$("partnerAnnuleer").addEventListener("click", () => {
  $("partnerForm").reset();
  toon("partnerForm", false);
  toon("partnerKnop");
});

$("partnerForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    const r = await api("/api/gegevens/mail", { method: "POST", body: { naam: $("partnerNaam").value, nieuw: $("partnerMail").value } });
    melding(r.bericht);
    if (r.demoLink) toonDemoLink(r.demoLink);
    $("partnerAnnuleer").click();
    await laadGegevens();
  } catch (e) { melding(e.message, "fout"); }
});

// ---------- demo ----------

function toonDemoBalk() {
  const balk = Object.assign(document.createElement("div"), {
    className: "demobalk",
    textContent: "Demo met verzonnen leden. Er gaan geen mails uit; inloggen kan als elk demo-account.",
  });
  document.body.prepend(balk);
}

async function toonDemoLogin() {
  const accounts = await api("/api/demo/accounts");
  const select = $("demoAccount");
  const groepen = [
    ["Beheer", (a) => a.beheerder],
    ["Leden, al ingeschreven", (a) => !a.beheerder && a.ingeschreven],
    ["Leden, nog niet ingeschreven", (a) => !a.beheerder && !a.ingeschreven && a.type !== "Begunstiger"],
    ["Begunstigers", (a) => !a.beheerder && !a.ingeschreven && a.type === "Begunstiger"],
  ];
  for (const [label, past] of groepen) {
    const groep = Object.assign(document.createElement("optgroup"), { label });
    for (const a of accounts.filter(past)) {
      groep.append(Object.assign(document.createElement("option"), {
        value: a.email,
        textContent: a.beheerder || a.naam === a.relatienaam ? a.naam : `${a.naam} (partner van ${a.relatienaam})`,
      }));
    }
    if (groep.children.length) select.append(groep);
  }
  $("login").querySelector("p").textContent = "Dit is een demo: kies een verzonnen lid of de beheerder en log direct in, zonder mail.";
  toon("loginForm", false);
  toon("demoLogin");
}

$("demoInloggen").addEventListener("click", async () => {
  try {
    await api("/api/demo/login", { method: "POST", body: { email: $("demoAccount").value } });
    location.href = "/";
  } catch (e) { melding(e.message, "fout"); }
});

/** In de demo gaat er geen bevestigingsmail uit; toon de link dan in de melding. */
function toonDemoLink(href) {
  const div = $("melding").querySelector(".melding");
  if (!div) return;
  div.append(" Demo: ", Object.assign(document.createElement("a"), { href, textContent: "open de bevestigingslink" }), ".");
}

$("uitloggen").addEventListener("click", async () => {
  await api("/api/uitloggen", { method: "POST" });
  location.href = "/";
});

start().catch((e) => melding(e.message, "fout"));
