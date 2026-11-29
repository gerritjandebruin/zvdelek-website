"""Maak leden.csv uit administratie.xlsx van de penningmeester.

Gebruik: python scripts/leden-uit-administratie.py "<pad>/administratie.xlsx" [leden.csv]

Neemt elke relatie van het type Lid, Aspirant of Begunstiger die bij de start van het seizoen
(seizoen.van in seizoen.json) nog lid is: 'Tot' leeg of later. Per relatie komen
alle contactpersonen met een mailadres erin (hoofdcontact en partners), met het
adres van het hoofdcontact (anders van de eerste contactpersoon met een adres),
het telefoonnummer per contactpersoon, het type lidmaatschap en de schepen met hun
ligplaats of wachtlijststatus (tabblad Schepen). Een
relatie zonder mailadres komt er ook in, zodat de beheerder namens dat lid kan
inschrijven. Leest het werkboek alleen; vereist openpyxl.
"""

import csv
import datetime as dt
import json
import sys
from pathlib import Path

import openpyxl

TYPES = {"Lid", "Aspirant", "Begunstiger"}  # begunstigers mogen diensten draaien, hoeven niet


def rijen(ws):
    it = ws.iter_rows(values_only=True)
    kop = next(it)
    for r in it:
        yield dict(zip(kop, r))


def tekst(v):
    return "" if v is None else str(v).strip()


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    bron = Path(sys.argv[1])
    doel = Path(sys.argv[2] if len(sys.argv) > 2 else "leden.csv")
    config = json.loads((Path(__file__).parent.parent / "seizoen.json").read_text(encoding="utf-8"))
    peildatum = dt.date.fromisoformat(config["seizoen"]["van"])

    wb = openpyxl.load_workbook(bron, read_only=True, data_only=True)
    relaties = {}
    types = {}
    for r in rijen(wb["Relaties"]):
        tot = r.get("Tot")
        if isinstance(tot, dt.datetime):
            tot = tot.date()
        if r.get("Relatie") and r.get("Type") in TYPES and (tot is None or tot > peildatum):
            relaties[r["Relatie"]] = r.get("Naam") or r["Relatie"]
            types[r["Relatie"]] = tekst(r.get("Type"))

    schepen = {}
    for s in rijen(wb["Schepen"]):
        rel = s.get("Relatie")
        if rel not in relaties:
            continue
        status = s.get("Status")
        if status == "Toegewezen" and s.get("Ligplaats"):
            waar = f"ligplaats {tekst(s['Ligplaats'])}"
        elif status == "Wachtlijst":
            waar = "op de wachtlijst"
        elif status == "Buiten_haven":
            waar = "buiten de haven"
        else:
            waar = tekst(status).lower() or "status onbekend"
        schepen.setdefault(rel, []).append(f"{tekst(s.get('Naam')) or 'naamloos'}: {waar}")

    contacten = [c for c in rijen(wb["Contacten"]) if c.get("Relatie") in relaties]
    adres = {}
    # Hoofdcontacten eerst, zodat hun adres voorgaat.
    for c in sorted(contacten, key=lambda c: not c.get("Hoofdcontact")):
        if c["Relatie"] not in adres and c.get("Straat"):
            adres[c["Relatie"]] = [tekst(c.get(k)) for k in ("Straat", "Huisnummer", "Postcode", "Plaats")]

    uit = []
    met_mail = set()
    for c in contacten:
        rel = c["Relatie"]
        mail = tekst(c.get("Mail")).lower()
        telefoon = ", ".join(t for t in (tekst(c.get("Tel")), tekst(c.get("Tel2"))) if t)
        if mail:
            uit.append((rel, relaties[rel], c.get("Naam") or relaties[rel], mail, telefoon))
            met_mail.add(rel)
    zonder = sorted(set(relaties) - met_mail)
    uit += [(rel, relaties[rel], relaties[rel], "", "") for rel in zonder]
    uit = [r + tuple(adres.get(r[0], ["", "", "", ""])) + (types[r[0]], "; ".join(schepen.get(r[0], [])))
           for r in sorted(uit)]

    with doel.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["relatie", "relatienaam", "naam", "email", "telefoon",
                    "straat", "huisnummer", "postcode", "plaats", "type", "schepen"])
        w.writerows(uit)
    print(f"{len(relaties)} relaties, {len(uit) - len(zonder)} adressen -> {doel}")
    zonder_adres = sorted(set(relaties) - set(adres))
    if zonder_adres:
        print(f"Zonder adres: {', '.join(relaties[r] for r in zonder_adres)}")
    if zonder:
        print(f"Zonder mailadres (inschrijven via de beheerder): {', '.join(relaties[r] for r in zonder)}")


if __name__ == "__main__":
    main()
