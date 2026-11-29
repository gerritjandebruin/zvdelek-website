// Mail versturen via Microsoft Graph (client credentials). Zonder
// GRAPH_CLIENT_SECRET (lokaal) wordt de mail alleen in de console gelogd.

import { kortDatum } from "../public/regels.js";

/** aan: lijst met adressen; één mail aan allemaal. */
export async function stuurMail(env, { aan, onderwerp, tekst, bijlage }) {
  if (!env.GRAPH_CLIENT_SECRET) {
    console.log(`\n=== MAIL (niet verstuurd) aan ${aan.join(", ")} ===\nOnderwerp: ${onderwerp}\n\n${tekst}\n${bijlage ? `[bijlage ${bijlage.naam}]\n` : ""}===`);
    return;
  }
  const tokenRes = await fetch(`https://login.microsoftonline.com/${env.GRAPH_TENANT_ID}/oauth2/v2.0/token`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: env.GRAPH_CLIENT_ID,
      client_secret: env.GRAPH_CLIENT_SECRET,
      scope: "https://graph.microsoft.com/.default",
      grant_type: "client_credentials",
    }),
  });
  if (!tokenRes.ok) throw new Error(`Graph-token mislukt: ${tokenRes.status}`);
  const { access_token } = await tokenRes.json();

  const message = {
    subject: onderwerp,
    body: { contentType: "Text", content: tekst },
    toRecipients: aan.map((address) => ({ emailAddress: { address } })),
  };
  if (bijlage) {
    message.attachments = [{
      "@odata.type": "#microsoft.graph.fileAttachment",
      name: bijlage.naam,
      contentType: bijlage.type,
      contentBytes: btoa(unescape(encodeURIComponent(bijlage.inhoud))),
    }];
  }
  const res = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env.MAIL_AFZENDER)}/sendMail`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access_token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message, saveToSentItems: true }),
  });
  if (!res.ok) throw new Error(`Graph sendMail mislukt: ${res.status} ${await res.text()}`);
}

export function dienstenTekst(diensten) {
  return diensten.map((d) => `- ${kortDatum(d.datum)} ${d.datum.slice(0, 4)}, ${d.van}–${d.tot}${d.feestdag ? ` (${d.feestdag})` : ""}`).join("\n");
}

const VTIMEZONE = [
  "BEGIN:VTIMEZONE", "TZID:Europe/Amsterdam",
  "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT",
  "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000", "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD",
  "END:VTIMEZONE",
];

/** Agendabestand met alle diensten van één lid. */
export function maakIcs(diensten, config) {
  const stempel = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const regels = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ZV de Lek//Diensten//NL", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", ...VTIMEZONE];
  for (const d of diensten) {
    const dag = d.datum.replace(/-/g, "");
    regels.push(
      "BEGIN:VEVENT",
      `UID:dienst-${d.datum}@zvdelek.nl`,
      `DTSTAMP:${stempel}`,
      `DTSTART;TZID=Europe/Amsterdam:${dag}T${d.van.replace(":", "")}00`,
      `DTEND;TZID=Europe/Amsterdam:${dag}T${d.tot.replace(":", "")}00`,
      "SUMMARY:Havendienst ZV de Lek",
      `LOCATION:${(config.locatie ?? "").replace(/,/g, "\\,")}`,
      "END:VEVENT",
    );
  }
  regels.push("END:VCALENDAR");
  return regels.join("\r\n") + "\r\n";
}
