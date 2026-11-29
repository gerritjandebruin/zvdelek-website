import { kortDatum } from "./regels.js";
import { vraagBevestiging } from "./bevestig.js";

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

function cel(tr, tekst) {
  const td = document.createElement("td");
  td.textContent = tekst ?? "";
  tr.append(td);
}

function optie(select, waarde, tekst) {
  const o = document.createElement("option");
  o.value = waarde;
  o.textContent = tekst;
  select.append(o);
}

let overzicht;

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
    cel(tr, w.door);
    const td = document.createElement("td");
    const b = document.createElement("button");
    b.className = "licht";
    b.textContent = "Verwerkt";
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

async function laad() {
  const config = await api("/api/config");
  if (config.demo && !document.querySelector(".demobalk")) {
    document.body.prepend(Object.assign(document.createElement("div"), {
      className: "demobalk",
      textContent: "Demo met verzonnen leden. Er gaan geen mails uit.",
    }));
  }
  overzicht = await api("/api/beheer/overzicht");
  const geboekt = overzicht.diensten.filter((d) => d.relatie);
  $("stand").textContent = `${geboekt.length} van ${overzicht.diensten.length} diensten geboekt in ${overzicht.seizoen}; ${overzicht.nietIngeschreven.length} leden nog niet ingeschreven.`;

  await laadWijzigingen();

  const tbody = $("rooster");
  tbody.innerHTML = "";
  for (const d of overzicht.diensten) {
    const tr = document.createElement("tr");
    if (!d.relatie) tr.className = "vrij";
    cel(tr, `${kortDatum(d.datum)} (${d.datum})`);
    cel(tr, d.soort === "weekend" ? `weekend/feestdag${d.feestdag ? `: ${d.feestdag}` : ""}` : "doordeweeks");
    cel(tr, `${d.van}–${d.tot}`);
    cel(tr, d.relatie ? `${d.naam} (${d.relatie})` : "vrij");
    cel(tr, d.emails ?? "");
    cel(tr, d.pakket);
    tbody.append(tr);
  }

  const ingeschreven = new Map(geboekt.map((d) => [d.relatie, d.naam]));
  $("aLid").innerHTML = "";
  optie($("aLid"), "", "Kies een lid…");
  for (const [relatie, naam] of [...ingeschreven].sort((a, b) => a[1].localeCompare(b[1]))) optie($("aLid"), relatie, `${naam} (${relatie})`);

  $("bLid").innerHTML = "";
  optie($("bLid"), "", "Kies een lid…");
  for (const l of overzicht.nietIngeschreven) optie($("bLid"), l.relatie, `${l.naam} (${l.relatie})${l.adressen ? "" : ", geen mail"}`);
  if (!$("bPakket").options.length) for (const p of config.pakketten) optie($("bPakket"), p.id, `Pakket ${p.id}: ${p.naam}`);

  const zonder = $("zonder");
  zonder.innerHTML = "";
  for (const l of overzicht.nietIngeschreven) {
    const li = document.createElement("li");
    li.textContent = `${l.naam} (${l.relatie})${l.adressen ? "" : ", geen mailadres"}`;
    zonder.append(li);
  }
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
  const van = $("vVan").value.trim(), naar = $("vNaar").value.trim();
  const doelBezet = overzicht.diensten.some((d) => d.datum === naar && d.relatie);
  actie(() => doelBezet ? api("/api/beheer/wissel", { a: van, b: naar }) : api("/api/beheer/verplaats", { van, naar }),
    doelBezet ? `Diensten van ${van} en ${naar} geruild.` : `Dienst verplaatst van ${van} naar ${naar}.`);
});

$("annuleerForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const relatie = $("aLid").value;
  const knop = ev.submitter ?? $("annuleerForm").querySelector("button");
  vraagBevestiging(knop, `Inschrijving van ${$("aLid").selectedOptions[0].textContent} annuleren? Het lid krijgt een mail.`, "Ja, annuleren",
    () => actie(() => api("/api/beheer/annuleer", { relatie }), "Inschrijving geannuleerd."), $("annuleerForm"));
});

$("boekForm").addEventListener("submit", (ev) => {
  ev.preventDefault();
  const datums = $("bDatums").value.split(/[\s,;]+/).filter(Boolean);
  actie(() => api("/api/beheer/boek", { relatie: $("bLid").value, pakket: $("bPakket").value, datums }), "Lid ingeschreven.");
});

laad().catch((e) => melding(e.message, "fout"));
