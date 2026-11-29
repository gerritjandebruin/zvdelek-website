// Maandagenda (ma t/m zo) met vorige/volgende-knoppen, gedeeld door de ledenpagina
// en de beheerpagina. Wat er in een dag staat, bepaalt de aanroeper met vulCel.

const MAANDNAMEN = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];
const WEEKDAGEN = ["ma", "di", "wo", "do", "vr", "za", "zo"];

export const maandVan = (datum) => datum.slice(0, 7);
const maandNaam = (maand) => `${MAANDNAMEN[Number(maand.slice(5)) - 1]} ${maand.slice(0, 4)}`;

/** De maand waarmee de agenda opent: die van de eerste dienst na vandaag. */
export function beginMaand(dagen, vandaag) {
  const eerst = dagen.find((d) => d.datum > vandaag) ?? dagen[0];
  return maandVan(eerst.datum);
}

/**
 * Teken de agenda van `maand` in `houder`. `dagen` zijn de diensten van het seizoen
 * ({ datum, soort, feestdag }); vulCel(cel, datum, dienst) vult elke dag, waarbij
 * dienst undefined is op dagen zonder dienst. zetMaand(maand) wordt aangeroepen
 * bij vorige/volgende. isVrij(dienst) is optioneel en zet een vrij-teller bij de maand.
 */
export function agenda(houder, { maand, dagen, vandaag, isVrij }, zetMaand, vulCel) {
  const maanden = [...new Set(dagen.map((d) => maandVan(d.datum)))];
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
  for (const w of WEEKDAGEN) raster.append(Object.assign(document.createElement("div"), { className: "weekdag", textContent: w }));
  const eerste = new Date(`${maand}-01T12:00:00Z`);
  const cellen = [];
  for (let k = 0; k < (eerste.getUTCDay() + 6) % 7; k++) cellen.push([Object.assign(document.createElement("div"), { className: "cel leeg" })]);
  const dagenInMaand = new Date(Date.UTC(eerste.getUTCFullYear(), eerste.getUTCMonth() + 1, 0)).getUTCDate();
  const perDatum = new Map(dagen.map((d) => [d.datum, d]));
  for (let dag = 1; dag <= dagenInMaand; dag++) {
    const datum = `${maand}-${String(dag).padStart(2, "0")}`;
    const d = perDatum.get(datum);
    const cel = document.createElement("div");
    cel.className = `cel ${d ? d.soort : "geen"}${datum === vandaag ? " vandaag" : ""}${datum <= vandaag ? " voorbij" : ""}`;
    cel.append(Object.assign(document.createElement("span"), { className: "nr", textContent: dag }));
    if (d?.feestdag) cel.append(Object.assign(document.createElement("span"), { className: "feest", textContent: d.feestdag }));
    vulCel(cel, datum, d);
    cellen.push([cel, d]);
  }
  // Met `isVrij` staat naast de maandnaam hoeveel diensten er na vandaag nog vrij zijn.
  if (isVrij) {
    const komend = dagen.filter((d) => maandVan(d.datum) === maand && d.datum > vandaag);
    const aantal = komend.filter(isVrij).length;
    if (komend.length) titel.append(Object.assign(document.createElement("span"), { className: "aantalvrij", textContent: aantal ? `${aantal} vrij` : "vol" }));
  }
  // Weken helemaal buiten het seizoen laten we weg.
  for (let w = 0; w < cellen.length; w += 7) {
    const week = cellen.slice(w, w + 7);
    if (week.some(([, d]) => d)) raster.append(...week.map(([cel]) => cel));
  }
  houder.append(kop, raster);
}
