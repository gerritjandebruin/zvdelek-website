import { controleerKeuze, kortDatum, ruilFout, telKeuze, zoekPakket } from "./regels.js";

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

async function start() {
  config = await api("/api/config");
  if (new URLSearchParams(location.search).get("fout") === "link") {
    melding("Deze inloglink is verlopen of ongeldig. Vraag hieronder een nieuwe aan.", "fout");
    history.replaceState(null, "", "/");
  }
  $("tijden").textContent = `Weekend en feestdagen ${config.tijden.weekend.van}–${config.tijden.weekend.tot}, doordeweeks ${config.tijden.doordeweeks.van}–${config.tijden.doordeweeks.tot}. Seizoen ${kortDatum(config.seizoen.van)} t/m ${kortDatum(config.seizoen.tot)} ${config.jaar}.`;
  $("uitlegTekst").textContent = "Elk lid draait één pakket diensten per seizoen. Kies een pakket en daarna je data; je kunt pas inschrijven als het pakket compleet is. Je krijgt een bevestiging per mail.";
  toon("uitleg");
  document.querySelectorAll(".contact").forEach((el) => { el.textContent = config.contact; });

  let ik;
  try {
    ik = await api("/api/ik");
  } catch (e) {
    if (e.status === 401) return toon("login");
    throw e;
  }
  $("wie").textContent = `Ingelogd als ${ik.naam}` + (ik.relatienaam && ik.relatienaam !== ik.naam ? ` (namens ${ik.relatienaam})` : "");
  toon("voet");
  toon("beheerLink", ik.beheerder);
  await laadRooster();
  await laadRuil();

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
  const tbody = $("rooster");
  tbody.innerHTML = "";
  for (const d of rooster) {
    const tr = document.createElement("tr");
    if (!d.naam) tr.className = "vrij";
    if (d.eigen) tr.className = "eigen";
    for (const tekst of [
      kortDatum(d.datum) + (d.feestdag ? ` (${d.feestdag})` : ""),
      `${d.van}–${d.tot}`,
      d.naam ?? "vrij",
    ]) {
      const td = document.createElement("td");
      td.textContent = tekst;
      tr.append(td);
    }
    tbody.append(tr);
  }
  toon("roosterBlok");
}

function mailMelding(mail, basis) {
  if (mail === "mislukt") return `${basis} De bevestigingsmail kon niet worden verstuurd; je data staan hieronder.`;
  return `${basis} Je krijgt een bevestiging per mail.`;
}

function toonMijn(ik) {
  const pakket = zoekPakket(ik.inschrijving.pakket, config);
  $("mijnPakket").textContent = `Pakket ${pakket.id}: ${pakket.naam}.`;
  const ul = $("mijnLijst");
  ul.innerHTML = "";
  for (const d of ik.inschrijving.diensten) {
    const li = document.createElement("li");
    li.append(`${kortDatum(d.datum)}, ${d.van}–${d.tot}${d.feestdag ? ` (${d.feestdag})` : ""} `);
    if (d.datum > config.vandaag) li.append(ruilKeuze(d.datum));
    ul.append(li);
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
  const regel = (tekst, knoppen) => {
    const p = document.createElement("p");
    p.className = "rij";
    p.append(tekst);
    for (const [label, klasse, actie] of knoppen) {
      const b = document.createElement("button");
      b.textContent = label;
      if (klasse) b.className = klasse;
      b.addEventListener("click", actie);
      p.append(b);
    }
    lijst.append(p);
  };
  const beantwoord = (id, actie, ok) => async () => {
    try {
      await api(`/api/ruil/${id}/${actie}`, { method: "POST" });
      melding(ok);
      await herlaad();
    } catch (e) { melding(e.message, "fout"); await herlaad(); }
  };
  for (const v of ontvangen) {
    regel(`${v.naam} wil ruilen: jij neemt ${kortDatum(v.hunDatum)} over, ${v.naam} neemt jouw ${kortDatum(v.jouwDatum)}.`, [
      ["Accepteren", "", beantwoord(v.id, "accepteer", "De ruil is rond. Jullie krijgen allebei een mail met de nieuwe data.")],
      ["Afwijzen", "licht", beantwoord(v.id, "afwijzen", `Afgewezen; ${v.naam} krijgt een mail.`)],
    ]);
  }
  for (const v of verstuurd) {
    regel(`Je hebt ${v.naam} gevraagd jouw ${kortDatum(v.jouwDatum)} te ruilen voor ${kortDatum(v.hunDatum)}. Wacht op antwoord.`, [
      ["Intrekken", "licht", beantwoord(v.id, "intrekken", "Ruilverzoek ingetrokken.")],
    ]);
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
    label.innerHTML = `<input type="radio" name="pakket"> <b>Pakket ${p.id}</b>: `;
    label.append(p.naam);
    const input = label.querySelector("input");
    input.value = p.id;
    input.addEventListener("change", () => { gekozen = new Set(); tekenKalender(); });
    blok.append(label);
  }
  toon("kiezen");
}

const pakketId = () => document.querySelector("input[name=pakket]:checked")?.value;

function tekenKalender() {
  const pakket = zoekPakket(pakketId(), config);
  toon("kalenderBlok", !!pakket);
  if (!pakket) return;
  const telling = telKeuze([...gekozen], config);
  const kal = $("kalender");
  kal.innerHTML = "";
  let maand = null, dagen;
  for (const d of vrij) {
    if (pakket[d.soort] === 0) continue;
    const m = d.datum.slice(0, 7);
    if (m !== maand) {
      maand = m;
      const blok = document.createElement("div");
      blok.className = "maand";
      blok.innerHTML = `<h3>${MAANDNAMEN[Number(m.slice(5)) - 1]}</h3><div class="dagen"></div>`;
      kal.append(blok);
      dagen = blok.querySelector(".dagen");
    }
    const knop = document.createElement("button");
    knop.type = "button";
    knop.className = `dag ${d.soort}${gekozen.has(d.datum) ? " gekozen" : ""}`;
    knop.textContent = kortDatum(d.datum) + (d.feestdag ? ` · ${d.feestdag}` : "");
    knop.title = `${soortNaam[d.soort]}, ${d.van}–${d.tot}`;
    knop.setAttribute("aria-pressed", gekozen.has(d.datum));
    knop.disabled = !gekozen.has(d.datum) && telling[d.soort] >= pakket[d.soort];
    knop.addEventListener("click", () => {
      gekozen.has(d.datum) ? gekozen.delete(d.datum) : gekozen.add(d.datum);
      tekenKalender();
    });
    dagen.append(knop);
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
    toon("kiezen", false);
    await laadRooster();
    toonMijn(await api("/api/ik"));
  } catch (e) {
    melding(e.message, "fout");
    await laadRooster();
    gekozen = new Set([...gekozen].filter((d) => vrij.some((v) => v.datum === d)));
    tekenKalender();
  }
});

$("annuleer").addEventListener("click", async () => {
  if (!confirm("Weet je zeker dat je je inschrijving wilt annuleren? Je data komen dan vrij voor anderen.")) return;
  try {
    await api("/api/annuleer", { method: "POST" });
    melding("Je inschrijving is geannuleerd. Kies hieronder opnieuw.");
    toon("mijn", false);
    gekozen = new Set();
    await laadRooster();
    toonKiezen();
  } catch (e) { melding(e.message, "fout"); }
});

$("loginForm").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  try {
    const r = await api("/api/login", { method: "POST", body: { email: $("email").value } });
    melding(r.bericht);
  } catch (e) { melding(e.message, "fout"); }
});

$("uitloggen").addEventListener("click", async () => {
  await api("/api/uitloggen", { method: "POST" });
  location.href = "/";
});

start().catch((e) => melding(e.message, "fout"));
