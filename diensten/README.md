# Havendiensten ZV de Lek

Met deze tool schrijven leden zich in voor de haven- en kantinediensten. Hij vervangt de WordPress-plugin Appointment Hour Booking op zvdelek.nl/leden.

De tool staat in de map `diensten/` van de websiterepository, maar draait los van de website: bij Cloudflare (Worker + D1), niet op GitHub Pages. Alle commando's hieronder voer je uit in `diensten/`. De website linkt ernaar via `dienstinschrijving` in `src/_data/site.json`.

## Hoe het werkt

- Het pakket hoort bij een **relatie**: een lid of aspirant uit de administratie (één boot). Iedereen met een mailadres bij die relatie kan inloggen, dus ook een partner, en schrijft dan in namens het lid.
- Wie inlogt vult zijn e-mailadres in. Staat dat adres in de ledenlijst, dan krijgt hij een inloglink. De link werkt een uur; daarna blijft hij 30 dagen ingelogd.
- Het lid kiest één pakket en daarna zijn data. De pagina toont alleen vrije data, telt mee en zet de knop pas aan als het pakket compleet is. De server controleert alles opnieuw. Eén lid per dienst en één pakket per lid per seizoen worden afgedwongen door de database.
- Daarna krijgen alle adressen van het lid een bevestigingsmail met alle data en een agendabestand (`.ics`).
- Ingelogde leden zien het hele rooster met namen (geen mailadressen).
- **Ruilen en verplaatsen doen leden zelf**, tot de dag van de dienst en alleen binnen dezelfde soort (weekend/feestdag of doordeweeks), zodat het pakket blijft kloppen:
  - Verplaatsen naar een vrije datum gaat direct.
  - Ruilen met een ander lid is een verzoek: dat lid krijgt een mail, ziet het verzoek na inloggen bovenaan en accepteert of wijst af. Pas bij accepteren wisselen de diensten, en dan krijgen beide leden hun nieuwe data per mail. Wie het verzoek deed, kan het intrekken.
  - Verandert een van de twee diensten intussen (verplaatst, geannuleerd, al geweest), dan vervalt het verzoek vanzelf.
  - Met een lid zonder mailadres kan niet online geruild worden; die ruil regelt de beheerder.
- **Mijn gegevens:** een lid ziet en wijzigt zelf zijn naam, adres en mailadressen, en kan een adres toevoegen, bijvoorbeeld van een partner.
  - Een nieuw of gewijzigd mailadres wordt pas actief na een klik op de bevestigingslink in een mail aan dát adres. Bij een gewijzigd adres krijgt het oude adres een melding.
  - Wijzigingen gelden direct in de tool. De beheerder krijgt een mail en ziet ze als open punt op de beheerpagina: verwerk ze in `administratie.xlsx` en vink ze daar af. De administratie blijft de bron.
  - Telefoonnummer, type lidmaatschap en boot met ligplaats (of wachtlijst) staan er ter inzage. Het telefoonnummer wijzigt het lid in Socie. Klopt het lidmaatschap of de ligplaats niet, dan mailt het lid met de knop "Klopt niet" naar `ledenadministratie` uit `seizoen.json`.
- Een lid kan zijn hele inschrijving zelf annuleren tot `wijzigenTotDagenVooraf` dagen voor zijn eerste dienst, en daarna opnieuw kiezen. Later gaat dat via `contact`.
- De beheerder (de adressen in `beheerders`) ziet op `/beheer.html` het rooster met mailadressen. Daar kan hij:
  - het rooster als CSV voor Excel downloaden;
  - een dienst verplaatsen of twee diensten laten ruilen. Dat kan alleen binnen dezelfde soort, zodat het pakket blijft kloppen;
  - een inschrijving annuleren;
  - iemand inschrijven namens een lid, ook een lid zonder mailadres;
  - zien wie nog niet ingeschreven is. Begunstigers staan daar niet bij: zij mogen een pakket kiezen, maar hoeven niet;
  - de gegevenswijzigingen van leden afvinken zodra ze in de administratie staan.

  Bij elke wijziging krijgt het lid een mail met zijn actuele data.

De onderdelen:

| Onderdeel | Wat |
| --- | --- |
| `seizoen.json` | Het enige bestand dat je per jaar aanpast |
| `public/` | De pagina's: `index.html` (leden), `beheer.html` (commissie), `regels.js` (pakketregels) en `gegevens.js` (controle van naam, mail en adres); de laatste twee gebruikt ook de server |
| `src/index.js` | De Cloudflare Worker: inloggen, boeken, beheer |
| `src/mail.js` | Mail via Microsoft Graph, plus het agendabestand |
| `migrations/` | Databaseschema (Cloudflare D1) |
| `scripts/leden-uit-administratie.py` | Maakt `leden.csv` uit `administratie.xlsx` van de penningmeester |
| `scripts/importeer-leden.js` | Zet `leden.csv` in de database |
| `test/` | Tests van de pakketregels en de gegevenscontrole (`npm test`) |

Alles draait gratis op Cloudflare: Workers (100.000 verzoeken per dag) en D1 (5 GB). De mail gaat via de Microsoft 365-tenant van de vereniging.

## Elk jaar

1. Pas `seizoen.json` aan:
   - `jaar`;
   - `seizoen.van` en `seizoen.tot`;
   - `inschrijvingOpen`: vanaf die datum kunnen leden kiezen;
   - `feestdagen`: alleen feestdagen binnen het seizoen. Een feestdag door de week telt als weekenddienst;
   - `geenDienst`: dagen zonder dienst, bijvoorbeeld een clubfeest, als `{"2027-06-12": "Clubfeest"}`;
   - zo nodig `pakketten`, `tijden`, `beheerders`, `contact` (vragen over diensten) en `ledenadministratie` (fouten in lidmaatschap of ligplaats).
2. Verwerk eerst de open wijzigingen van leden (beheerpagina) in de administratie en vink ze af. Zolang er wijzigingen openstaan, weigert de import, omdat hij ze anders overschrijft; met `--toch` gaat het alsnog.
3. Maak de ledenlijst uit de administratie. Het script neemt alle relaties van het type Lid, Aspirant of Begunstiger die op `seizoen.van` nog lid zijn, met alle contactpersonen die een mailadres hebben, het adres van het hoofdcontact, de telefoonnummers, het type lidmaatschap en de schepen uit het tabblad Schepen. Leden zonder mailadres komen er ook in; die schrijft de beheerder in. Het script leest het werkboek alleen en heeft `openpyxl` nodig.

   ```powershell
   python scripts\leden-uit-administratie.py "<map van het bestuur>\administratie.xlsx" leden.csv
   ```

   Zonder de administratie kan het ook met de hand: een CSV-bestand met de kolommen `relatie;relatienaam;naam;email;telefoon;straat;huisnummer;postcode;plaats;type;schepen`, zoals `voorbeeld-leden.csv`. Alleen `naam` en `email` zijn verplicht. `leden.csv` staat in `.gitignore` omdat er persoonsgegevens in staan; gooi het na de import weg.
4. Draai:

   ```powershell
   npm test
   ```

   ```powershell
   npm run leden:remote -- leden.csv
   ```

   ```powershell
   npm run deploy
   ```

Inschrijvingen van vorige jaren blijven in de database staan; elk seizoen telt los, op basis van `jaar`. Een nieuw lid halverwege het seizoen? Werk de administratie bij en draai stap 2, 3 en de import opnieuw: de ledenlijst wordt vervangen en de inschrijvingen blijven staan.

## Lokaal draaien

```powershell
npm install
```

```powershell
Copy-Item .dev.vars.voorbeeld .dev.vars
```

```powershell
npm run db:lokaal
```

```powershell
npm run leden:lokaal -- voorbeeld-leden.csv
```

```powershell
npm run dev
```

Open daarna http://localhost:8787. Zonder Graph-secret worden mails niet verstuurd maar in de terminal getoond, inclusief de inloglink. `TEST_VANDAAG` in `.dev.vars` speelt een datum na, zodat de inschrijving lokaal al open is. Log in als een adres uit `beheerders` om `/beheer.html` te zien. In `voorbeeld-leden.csv` heeft Anna een partner (Arie) en heeft Dirk geen mailadres.

Bij de eerste `npm install` vraagt npm om de install-scripts van `esbuild` en `workerd` goed te keuren. Die staan al in `allowScripts` in `package.json`.

## Demo

Een losse demo met verzonnen leden, om de tool te laten zien voordat er besloten is. Hij heeft een eigen Worker (`zvdelek-diensten-demo`) en een eigen database, en raakt de echte niet.

- **Inloggen:** bovenaan staat een balk "Demo met verzonnen leden". Je kiest een demo-account uit een lijst (leden, partners, begunstigers en een beheerder) en bent direct ingelogd, zonder mail.
- **Mail:** er gaan geen mails uit. Waar een lid een bevestigingslink zou krijgen (nieuw mailadres), staat die link in de melding op de pagina.
- **Datum:** "vandaag" staat vast op `TEST_VANDAAG` in `wrangler.jsonc`, zodat de inschrijving open is.
- **Inhoud:** `scripts/demo-vullen.js` zet er 28 verzonnen relaties in, met een deels gevuld rooster, een open ruilverzoek aan Anna Jansen en een open gegevenswijziging. Alle adressen zijn `@example.com`. Draai het opnieuw om de demo terug te zetten.

Lokaal:

```powershell
npm run demo:db:lokaal
```

```powershell
npm run demo:vullen:lokaal
```

```powershell
npm run demo:dev
```

Open daarna http://localhost:8788.

Online, eenmalig: log in met `npx wrangler login`, maak de database met `npx wrangler d1 create zvdelek-diensten-demo` en zet de `database_id` bij `env.demo` in `wrangler.jsonc`. Daarna, en bij elke nieuwe versie:

```powershell
npm run demo:db:remote
```

```powershell
npm run demo:vullen:remote
```

```powershell
npm run demo:deploy
```

De demo staat dan op `zvdelek-diensten-demo.<account>.workers.dev`.

## Eerste keer publiceren

Dit doe je één keer, met het Cloudflare-account van de vereniging.

1. Log in met `npx wrangler login`.
2. Maak de database met `npx wrangler d1 create zvdelek-diensten` en zet de `database_id` uit de uitvoer in `wrangler.jsonc`.
3. Maak de tabellen met `npm run db:remote` en importeer de leden met `npm run leden:remote -- leden.csv`.
4. Publiceer met `npm run deploy`. Koppel daarna in het Cloudflare-dashboard een eigen domein, bijvoorbeeld `diensten.zvdelek.nl` (Workers → zvdelek-diensten → Settings → Domains), of link vanaf de website naar het workers.dev-adres.

### Mail via Microsoft 365

1. Maak in Exchange een gedeelde mailbox `diensten@zvdelek.nl`. Die heeft geen licentie nodig.
2. Maak in Entra ID een app-registratie, bijvoorbeeld "Dienstenrooster". Noteer de tenant-ID en de client-ID en maak een client secret aan. Zet de app bij deze stap nog géén rechten.
3. Geef de app alleen recht om als die ene mailbox te mailen, via RBAC for Applications in Exchange Online PowerShell:

   ```powershell
   Connect-ExchangeOnline
   New-ServicePrincipal -AppId <client-id> -ObjectId <object-id van de enterprise app> -DisplayName "Dienstenrooster"
   New-ManagementScope -Name "Alleen diensten" -RecipientRestrictionFilter "PrimarySmtpAddress -eq 'diensten@zvdelek.nl'"
   New-ManagementRoleAssignment -App <client-id> -Role "Application Mail.Send" -CustomResourceScope "Alleen diensten"
   ```

   Geef de app niet ook nog Mail.Send in Entra: dat geldt voor alle mailboxen.
4. Zet `GRAPH_TENANT_ID` en `GRAPH_CLIENT_ID` in `wrangler.jsonc`. Het secret gaat er nooit in. Zet het als secret bij Cloudflare met `npx wrangler secret put GRAPH_CLIENT_SECRET` en noteer het in Bitwarden. Het secret verloopt (maximaal 2 jaar); zet een herinnering.

## Keuzes

- **Inloggen met een link per mail in plaats van een wachtwoord.** Daarmee zijn er geen wachtwoorden om te beheren, is één pakket per lid echt af te dwingen en bewijst het lid dat het adres van hem is. De link is binnen het uur herbruikbaar, omdat virusscanners in de mail (zoals Microsoft Defender) links vaak al vóór het lid openen.
- **Eén pakket per relatie, niet per mailadres.** Anders zouden lid en partner samen twee pakketten kunnen kiezen.
- **Leden zien namen, geen mailadressen.** Het rooster is alleen zichtbaar na inloggen; mailadressen ziet alleen de beheerder.
- **Adressen staan ook bij Cloudflare.** Alleen het eigen huishouden en de beheerder zien ze. Dat is nodig om ze te kunnen laten wijzigen; de administratie blijft de bron, en de import vervangt ze elk jaar.
- **Wijzigingen gelden direct, maar de administratie blijft de bron.** Zo kan een partner meteen inloggen, terwijl nota's, mutaties en de ligplaatsindeling aan de relaties in de Excel blijven hangen.
- **Alternatieven die zijn afgevallen:**
  - Microsoft Bookings en Forms/Power Automate kunnen de pakketregels niet afdwingen.
  - Google Apps Script met een Sheet zou een Google-account naast Microsoft 365 vragen en is lastiger te testen.
  - Socie (de ledenapp) kan wel agenda's, maar voor zover bekend geen pakketten.
