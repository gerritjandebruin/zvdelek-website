// Bevestiging in de pagina zelf. confirm() verschijnt niet in elke browser:
// ingebouwde browsers van apps onderdrukken het venster en geven dan meteen
// "nee", waardoor de knop niets lijkt te doen.

/**
 * Verberg `knop` en zet er een regel met de vraag, Ja en Nee voor in de plaats,
 * direct na `na` (standaard de knop zelf). Bij Ja draait `actie`.
 */
export function vraagBevestiging(knop, vraag, jaTekst, actie, na = knop) {
  if (na.nextElementSibling?.classList.contains("bevestig")) return;
  const div = document.createElement("div");
  div.className = "bevestig";
  const maakKnop = (tekst, klasse) => Object.assign(document.createElement("button"), { type: "button", className: klasse, textContent: tekst });
  const ja = maakKnop(jaTekst, "gevaar klein");
  const nee = maakKnop("Nee", "licht klein");
  const sluit = () => {
    div.remove();
    knop.hidden = false;
  };
  ja.addEventListener("click", async () => {
    ja.disabled = nee.disabled = true;
    try {
      await actie();
    } finally {
      sluit();
    }
  });
  nee.addEventListener("click", sluit);
  div.append(Object.assign(document.createElement("span"), { textContent: vraag }), ja, nee);
  knop.hidden = true;
  na.after(div);
  nee.focus();
}
