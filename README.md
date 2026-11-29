# Website ZV de Lek

Statische opvolger van de WordPress-site www.zvdelek.nl, gebouwd met [Eleventy](https://www.11ty.dev/) en [Bootstrap 5](https://getbootstrap.com/) en bedoeld voor GitHub Pages. Bootstrap komt uit npm en wordt bij het bouwen naar `/vendor/` gekopieerd, dus de site laadt niets van externe servers. Geen database, geen plugins, geen updates om bij te houden.

## Waar staat wat

| Pad | Inhoud |
| --- | --- |
| `src/*.md` | De pagina's: `index.md` (Home), `over-ons.md`, `passanten.md`, `contact.md`, `leden.md` |
| `src/_data/site.json` | Gegevens die op meer pagina's terugkomen: e-mail, telefoon, adres, **havendiensttijden**, passantentarieven, pdf's, statuten en HR, link naar de dienstinschrijving |
| `src/_includes/base.njk` | Kop, menu, foto bovenaan en voettekst van elke pagina |
| `src/css/style.css` | Eigen aanvullingen op Bootstrap (accentkleur `--accent` bovenaan) |
| `src/img/` | Foto's. De foto bovenaan een pagina kies je met `hero:` in de kop van de pagina |
| `src/docs/` | Pdf's |
| `diensten/` | De inschrijftool voor haven- en kantinediensten. Draait bij Cloudflare, niet op Pages; zie [diensten/README.md](diensten/README.md) |

De oude adressen `/over-ons/`, `/passanten/`, `/contact/` en `/leden/` bestaan gewoon; `/leden-login/` stuurt door naar `/leden/`.

## Een pagina bewerken

Open het `.md`-bestand in `src/` en pas de tekst aan. Het is Markdown: een lege regel begint een nieuwe alinea, `## Kop` is een tussenkop, `[tekst](/contact/)` is een link. Bovenaan staat tussen `---` de titel en de foto.

Dat kan ook rechtstreeks op GitHub: open het bestand, klik op het potlood, pas aan en kies **Commit changes**. De site wordt dan vanzelf opnieuw gepubliceerd (zodra de workflow actief is).

Tijden, tarieven en contactgegevens pas je aan in `src/_data/site.json`; ze veranderen dan op alle pagina's tegelijk.

- **Havendienst:** seizoen en tijden onder `havendienst` in `site.json`. De zin die daarvan gemaakt wordt (Contact, Passanten en de tooltip in de voettekst) staat alleen in `src/_includes/havendienst.njk`.
- **Tarieven:** de tabel op Contact komt uit `tarieven` in `site.json`. Nieuw jaar: voeg het jaartal toe aan `jaren` en een bedrag met dat jaartal aan elke regel; haal het oudste jaar weg als het voorbij is. Het kopje "Tarieven 2026" en de bedragen op Passanten pas je in `passanten.md` en onder `passanten` aan.

De uitklapblokken op Home staan bovenaan `src/index.md` onder `uitklap:`, als paren `titel` en `tekst`.

Statuten en HR: zet de pdf in `src/docs/` en vul bij `verenigingsdocumenten` in `site.json` de `url` in (`/docs/statuten.pdf`). Een document zonder url wordt niet getoond.

Een nieuwe pdf: zet hem in `src/docs/` en voeg hem toe aan `documenten` in `site.json`, met `"url": "/docs/bestandsnaam.pdf"`.

## Lokaal bekijken

Eenmalig [Node.js](https://nodejs.org/) installeren, dan in deze map:

```
npm install
npm start
```

De site draait op http://localhost:8080 en ververst bij elke wijziging. `npm run build` zet de complete site in `_site/`.

## Publiceren

De repository staat op [github.com/gerritjandebruin/zvdelek-website](https://github.com/gerritjandebruin/zvdelek-website). Elke push naar `main` publiceert de site binnen een paar minuten via `.github/workflows/pages.yml`, voorlopig op het testadres https://www.gerritjandebruin.nl/zvdelek-website/ (GitHub zet project-sites onder het eigen domein van het account). De workflow zet dan zelf `/zvdelek-website` voor alle interne links.

Pas na de mailmigratie: zet bij **Settings → Pages → Custom domain** `zvdelek.nl` in (het bestand `CNAME` in deze map zegt hetzelfde) en wijs DNS naar GitHub Pages. Raak de MX-records daarbij niet aan. Het voorvoegsel verdwijnt dan vanzelf bij de volgende publicatie.
