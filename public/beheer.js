import { controleerKeuze, kortDatum, telKeuze, zoekPakket } from "./regels.js";
import { vraagBevestiging } from "./bevestig.js";
import { agenda, beginMaand } from "./agenda.js";

const $ = (id) => document.getElementById(id);

async function api(pad, body) {
  const res = await fetch(pad, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : {});
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) { location.href = "/"; return; }
  if (!res.ok) throw new Error(data.fout ?? `Fout ${res.status}`);
  return data;
}

function melding(tekst, soort = "ok") {
  $("melding").innerHTML = "";
  const div = document.createElement("div");
  div.className = `melding ${soort}`;
  div.textContent = tekst;
  $("melding").append(div);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function cel(tr, inhoud) {
  const td = document.createElement("td");
  td.append(inhoud ?? "");
  tr.append(td);
}

function optie(select, waarde, tekst) {
  const o = document.createElement("option");
  o.value = waarde;
  o.textContent = tekst;
  select.append(o);
}

/** Mailto-link naar een of meer adressen ("a@x, b@y"); zonder adres gewoon de tekst. */
function mailLink(adressen, tekst = adressen) {
  if (!adressen) return tekst ?? "";
  return Object.assign(document.createElement("a"), { href: `mailto:${adressen.replace(/\s+/g, "")}`, textContent: tekst });
}

/** Kleine knop met een envelop die een mail opent. */
function mailKnop(adressen, label) {
  const a = Object.assign(document.createElement("a"), { className: "knop licht icoon", href: `mailto:${adressen.replace(/\s+/g, "")}`, title: label });
  a.setAttribute("aria-label", label);
  a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  return a;
}

let config;
let overzicht;
let roosterMaand;
let kiesMaand;
let gekozen = new Set();

// ---------- stand ----------

function voortgang(label, deel, totaal) {
  const pct = totaal ? Math.round((deel / totaal) * 100) : 0;
  const div = document.createElement("div");
  div.className = "voortgang";
  div.innerHTML = `<div class="voortgang-kop"><span></span><span></span></div>
    <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" style="height: 22px">
      <div class="progress-bar"></div>
    </div>`;
  const [l, r] = div.querySelectorAll(".voortgang-kop span");
  l.textContent = label;
  r.textContent = `${deel} van ${totaal}`;
  const balk = div.querySelector(".progress");
  balk.setAttribute("aria-valuenow", pct);
  balk.setAttribute("aria-label", label);
  const vulling = div.querySelector(".progress-bar");
  vulling.style.width = `${pct}%`;
  vulling.textContent = `${pct}%`;
  if (pct === 100) vulling.classList.add("bg-success");
  return div;
}

function tekenStand() {
  const geboekt = overzicht.diensten.filter((d) => d.relatie);
  const ingeschreven = new Set(geboekt.map((d) => d.relatie)).size;
  $("stand").replaceChildren(
    voortgang(`Diensten geboekt in ${overzicht.seizoen}`, geboekt.length, overzicht.diensten.length),
    voortgang("Leden ingeschreven", ingeschreven, ingeschreven + overzicht.nietIngeschreven.length),
  );
}

// ---------- nog niet ingeschreven ----------

function tekenZonder() {
  const zonder = overzicht.nietIngeschreven;
  $("zonderBlok").hidden = zonder.length === 0;
  $("zonder").replaceChildren(...zonder.map((l) => {
    const li = document.createElement("li");
    li.append(`${l.naam} (${l.relatie}) `, l.emails ? mailKnop(l.emails, `Mail ${l.naam}`) : Object.assign(document.createElement("span"), { className: "klein", textContent: "geen mailadres" }));
    return li;
  }));
  const alle = zonder.flatMap((l) => (l.emails ? l.emails.split(/,\s*/) : []));
  const p = $("herinnering");
  p.innerHTML = "";
  if (alle.length) {
    // In bcc, zodat leden elkaars adres niet zien.
    const onderwerp = encodeURIComponent(`Kies je havendiensten ${overzicht.seizoen}`);
    p.append(Object.assign(document.createElement("a"), {
      className: "knop licht klein",
      href: `mailto:?bcc=${alle.join(",")}&subject=${onderwerp}`,
      textContent: `Herinnering mailen aan ${zonder.filter((l) => l.emails).length} leden`,
    }));
  }
}

// ---------- wijzigingen ----------

async function laadWijzigingen() {
  const lijst = await api("/api/beheer/wijzigingen");
  const tbody = $("wijzigingen");
  tbody.innerHTML = "";
  for (const w of lijst) {
    const tr = document.createElement("tr");
    cel(tr, kortDatum(w.aangemaakt.slice(0, 10)).replace(/^\S+ /, ""));
    cel(tr, w.relatienaam ?? w.relatie);
    tr.lastChild.title = w.relatie;
    cel(tr, w.wat);
    cel(tr, w.oud);
    cel(tr, w.nieuw);
    cel(tr, mailLink(w.door));
    const td = document.createElement("td");
    const b = document.createElement("button");
    b.className = "licht icoon";
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    b.setAttribute("aria-label", "Verwerkt in de administratie");
    b.title = "Verwerkt in de administratie";
    b.addEventListener("click", async () => {
      try {
        await api(`/api/beheer/wijzigingen/${w.id}/verwerkt`, {});
        await laadWijzigingen();
      } catch (e) { melding(e.message, "fout"); }
    });
    td.append(b);
    tr.append(td);
    tbody.append(tr);
  }
  $("wijzigingenBlok").hidden = lijst.length === 0;
}

// ---------- rooster ----------

function tekenRooster() {
  roosterMaand ??= beginMaand(overzicht.diensten, config.vandaag);
  agenda($("rooster"), { maand: roosterMaand, dagen: overzicht.diensten, vandaag: config.vandaag, isVrij: (d) => !d.relatie },
    (m) => { roosterMaand = m; tekenRooster(); },
    (cel, datum, d) => {
      if (!d) return;
      cel.title = `${kortDatum(datum)}, ${d.van}–${d.tot}` + (d.relatie ? `: ${d.naam} (${d.relatie}), pakket ${d.pakket}` : ": vrij");
      const wie = Object.assign(document.createElement("span"), { className: d.relatie ? "wie" : "wie vrij" });
      if (!d.relatie) cel.classList.add("vrij");
      wie.append(d.relatie ? mailLink(d.emails, d.naam) : "vrij");
      cel.append(wie);
    });
  tekenVrijeData();
}

const SOORTEN = [["weekend", "Weekend en feestdagen, 16:00–21:00"], ["doordeweeks", "Doordeweeks, 19:00–21:00"]];

/** Alle vrije data vanaf morgen als lijst, per soort; handig om in een mail te plakken. */
function tekenVrijeData() {
  const vrij = overzicht.diensten.filter((d) => !d.relatie && d.datum > config.vandaag);
  $("vrijeData").hidden = vrij.length === 0;
  $("vrijeData").querySelector("summary").textContent = `Alle vrije data (${vrij.length})`;
  $("vrijeLijst").replaceChildren(...SOORTEN.flatMap(([soort, kop]) => {
    const data = vrij.filter((d) => d.soort === soort);
    if (!data.length) return [];
    const p = document.createElement("p");
    p.append(Object.assign(document.createElement("b"), { textContent: `${kop} (${data.length})` }), document.createElement("br"),
      data.map((d) => kortDatum(d.datum) + (d.feestdag ? ` (${d.feestdag})` : "")).join(", "));
    return [p];
  }));
}

$("kopieerVrij").addEventListener("click", async () => {
  const tekst = [...$("vrijeLijst").querySelectorAll("p")].map((p) => p.innerText).join("\n\n");
  try {
    await navigator.clipboard.writeText(tekst);
    melding("De lijst met vrije data staat op het klembord.");
  } catch { melding("Kopiëren lukte niet; selecteer de lijst en kopieer hem zelf.", "fout"); }
});

// ---------- inschrijven namens een lid ----------

function tekenKeuze() {
  const pakket = zoekPakket($("bPakket").value, config);
  const vrij = new Set(overzicht.diensten.filter((d) => !d.relatie && d.datum > config.vandaag).map((d) => d.datum));
  const telling = telKeuze([...gekozen], config);
  kiesMaand ??= beginMaand(overzicht.diensten, config.vandaag);
  agenda($("bKalender"), { maand: kiesMaand, dagen: overzicht.diensten, vandaag: config.vandaag },
    (m) => { kiesMaand = m; tekenKeuze(); },
    (cel, datum, d) => {
      if (!d) return;
      if (!pakket || !vrij.has(datum) || pakket[d.soort] === 0) {
        cel.classList.add("niet");
        if (d.relatie) cel.append(Object.assign(document.createElement("span"), { className: "wie", textContent: d.naam }));
        return;
      }
      const knop = document.createElement("button");
      knop.type = "button";
      knop.className = "kies";
      knop.setAttribute("aria-pressed", gekozen.has(datum));
      knop.setAttribute("aria-label", `${kortDatum(datum)} ${d.van}–${d.tot}`);
      knop.disabled = !gekozen.has(datum) && telling[d.soort] >= pakket[d.soort];
      knop.addEventListener("click", () => wissel(datum));
      cel.classList.add("kiesbaar");
      if (gekozen.has(datum)) cel.classList.add("gekozen");
      cel.append(knop);
    });

  $("bGekozen").replaceChildren(...[...gekozen].sort().map((datum) => {
    const chip = Object.assign(document.createElement("button"), { type: "button", className: "chip", textContent: `${kortDatum(datum)} ✕` });
    chip.setAttribute("aria-label", `${kortDatum(datum)} weghalen`);
    chip.addEventListener("click", () => wissel(datum));
    return chip;
  }));
  $("bTeller").innerHTML = pakket
    ? ["weekend", "doordeweeks"].filter((s) => pakket[s] > 0).map((s) =>
      `<b class="${telling[s] === pakket[s] ? "klaar" : ""}">${telling[s]} van ${pakket[s]}</b> ${s === "weekend" ? "weekend/feestdag" : "doordeweeks"}`).join(" · ")
    : "Kies eerst een pakket.";
  $("bInschrijven").disabled = !$("bLid").value || !pakket || !controleerKeuze(pakket.id, [...gekozen], config).ok;
}

function wissel(datum) {
  gekozen.has(datum) ? gekozen.delete(datum) : gekozen.add(datum);
  tekenKeuze();
}

// ---------- laden ----------

async function laad() {
  config = await api("/api/config");
  if (config.demo && !document.querySelector(".demobalk")) {
    document.body.prepend(Object.assign(document.createElement("div"), {
      className: "demobalk",
      textContent: "Demo met verzonnen leden. Er gaan geen mails uit.",
    }));
  }
  for (const id of ["vVan", "vNaar"]) {
    $(id).min = config.seizoen.van;
    $(id).max = config.seizoen.tot;
  }
  overzicht = await api("/api/beheer/overzicht");
  tekenStand();
  tekenZonder();
  await laadWijzigingen();
  tekenRooster();

  const ingeschreven = new Map(overzicht.diensten.filter((d) => d.relatie).map((d) => [d.relatie, d.naam]));
  $("aLid").innerHTML = "";
  optie($("aLid"), "", "Kies een lid…");
  for (const [relatie, naam] of [...ingeschreven].sort((a, b) => a[1].localeCompare(b[1]))) optie($("aLid"), relatie, `${naam} (${relatie})`);

  const bLid = $("bLid").value;
  $("bLid").innerHTML = "";
  optie($("bLid"), "", "Kies een lid…");
  for (const l of overzicht.nietIngeschreven) optie($("bLid"), l.relatie, `${l.naam} (${l.relatie})${l.adressen ? "" : ", geen mail"}`);
  $("bLid").value = overzicht.nietIngeschreven.some((l) => l.relatie === bLid) ? bLid : "";
  if (!$("bPakket").options.length) {
    optie($("bPakket"), "", "Kies een pakket…");
    for (const p of config.pakketten) optie($("bPakket"), p.id, `Pakket ${p.id}: ${p.naam}`);
  }
  gekozen = new Set([...gekozen].filter((d) => overzicht.diensten.some((x) => x.datum === d && !x.relatie)));
  tekenKeuze();
}

const MAILTEKST = {
  mislukt: " Let op: de mail aan het lid kon niet worden verstuurd.",
  "geen adres": " Dit lid heeft geen mailadres; laat het hem zelf weten.",
};

async function actie(fn, ok) {
  try {
    const r = await fn();
    melding(ok + (MAILTEKST[r?.mail] ?? ""));
    await laad();
  } catch (e) { melding(e.message, "fout"); }
}

$("verplaatsForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const van = $("vVan").value, naar = $("vNaar").value;
  const doelBezet = overzicht.diensten.some((d) => d.datum === naar && d.relatie);
  actie(() => doelBezet ? api("/api/beheer/wissel", { a: van, b: naar }) : api("/api/beheer/verplaats", { van, naar }),
    doelBezet ? `Diensten van ${kortDatum(van)} en ${kortDatum(naar)} geruild.` : `Dienst verplaatst van ${kortDatum(van)} naar ${kortDatum(naar)}.`);
});

$("annuleerForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const relatie = $("aLid").value;
  const knop = ev.submitter ?? $("annuleerForm").querySelector("button");
  vraagBevestiging(knop, `Inschrijving van ${$("aLid").selectedOptions[0].textContent} annuleren? Het lid krijgt een mail.`, "Ja, annuleren",
    () => actie(() => api("/api/beheer/annuleer", { relatie }), "Inschrijving geannuleerd."), $("annuleerForm"));
});

$("bPakket").addEventListener("change", () => { gekozen = new Set(); tekenKeuze(); });
$("bLid").addEventListener("change", tekenKeuze);

$("boekForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const datums = [...gekozen].sort();
  actie(async () => {
    const r = await api("/api/beheer/boek", { relatie: $("bLid").value, pakket: $("bPakket").value, datums });
    gekozen = new Set();
    return r;
  }, "Lid ingeschreven.");
});

laad().catch((e) => melding(e.message, "fout"));
