"""Maak leden.csv uit administratie.xlsx van de penningmeester.

Gebruik: python scripts/leden-uit-administratie.py "<pad>/administratie.xlsx" [leden.csv]

Neemt elke relatie van het type Lid of Aspirant die bij de start van het seizoen
(seizoen.van in seizoen.json) nog lid is: 'Tot' leeg of later. Per relatie komen
alle contactpersonen met een mailadres erin (hoofdcontact en partners). Een
relatie zonder mailadres komt er ook in, zodat de beheerder namens dat lid kan
inschrijven. Leest het werkboek alleen; vereist openpyxl.
"""

import csv
import datetime as dt
import json
import sys
from pathlib import Path

import openpyxl

TYPES = {"Lid", "Aspirant"}


def rijen(ws):
    it = ws.iter_rows(values_only=True)
    kop = next(it)
    for r in it:
        yield dict(zip(kop, r))


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    bron = Path(sys.argv[1])
    doel = Path(sys.argv[2] if len(sys.argv) > 2 else "leden.csv")
    config = json.loads((Path(__file__).parent.parent / "seizoen.json").read_text(encoding="utf-8"))
    peildatum = dt.date.fromisoformat(config["seizoen"]["van"])

    wb = openpyxl.load_workbook(bron, read_only=True, data_only=True)
    relaties = {}
    for r in rijen(wb["Relaties"]):
        tot = r.get("Tot")
        if isinstance(tot, dt.datetime):
            tot = tot.date()
        if r.get("Relatie") and r.get("Type") in TYPES and (tot is None or tot > peildatum):
            relaties[r["Relatie"]] = r.get("Naam") or r["Relatie"]

    uit = []
    met_mail = set()
    for c in rijen(wb["Contacten"]):
        rel = c.get("Relatie")
        mail = (c.get("Mail") or "").strip().lower()
        if rel in relaties and mail:
            uit.append((rel, relaties[rel], c.get("Naam") or relaties[rel], mail))
            met_mail.add(rel)
    zonder = sorted(set(relaties) - met_mail)
    uit += [(rel, relaties[rel], relaties[rel], "") for rel in zonder]
    uit.sort()

    with doel.open("w", encoding="utf-8", newline="") as f:
        w = csv.writer(f, delimiter=";")
        w.writerow(["relatie", "relatienaam", "naam", "email"])
        w.writerows(uit)
    print(f"{len(relaties)} relaties, {len(uit) - len(zonder)} adressen -> {doel}")
    if zonder:
        print(f"Zonder mailadres (inschrijven via de beheerder): {', '.join(relaties[r] for r in zonder)}")


if __name__ == "__main__":
    main()
