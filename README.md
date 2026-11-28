# Havendiensten ZV de Lek

Met deze tool schrijven leden zich in voor de haven- en kantinediensten. Hij vervangt de WordPress-plugin Appointment Hour Booking op zvdelek.nl/leden.

## Hoe het werkt

- Een lid vult zijn e-mailadres in. Staat dat adres in de ledenlijst, dan krijgt hij een inloglink. De link werkt een uur; daarna blijft het lid 30 dagen ingelogd.
- Het lid kiest één pakket en daarna zijn data. De pagina toont alleen vrije data, telt mee en zet de knop pas aan als het pakket compleet is. De server controleert alles opnieuw. Eén lid per dienst en één pakket per lid per seizoen worden afgedwongen door de database.
- Daarna krijgt het lid een bevestigingsmail met alle data en een agendabestand (`.ics`).
- Een lid kan zelf annuleren tot `wijzigenTotDagenVooraf` dagen voor zijn eerste dienst, en daarna opnieuw kiezen. Later wijzigen gaat via de havencommissie.
- De havencommissie (de adressen in `beheerders`) ziet op `/beheer.html` het rooster. Daar kan de commissie:
  - het rooster als CSV voor Excel downloaden;
  - een dienst verplaatsen of twee diensten laten ruilen. Dat kan alleen binnen dezelfde soort, zodat het pakket blijft kloppen;
  - een inschrijving annuleren;
  - iemand inschrijven namens een lid;
  - zien wie nog niet ingeschreven is.

  Bij elke wijziging krijgt het lid een mail met zijn actuele data.

De onderdelen:

| Onderdeel | Wat |
| --- | --- |
| `seizoen.json` | Het enige bestand dat je per jaar aanpast |
| `public/` | De pagina's: `index.html` (leden), `beheer.html` (commissie), `regels.js` (pakketregels, ook gebruikt door de server) |
| `src/index.js` | De Cloudflare Worker: inloggen, boeken, beheer |
| `src/mail.js` | Mail via Microsoft Graph, plus het agendabestand |
| `migrations/` | Databaseschema (Cloudflare D1) |
| `scripts/importeer-leden.js` | Zet een ledenlijst (CSV) in de database |
| `test/` | Tests van de pakketregels (`npm test`) |

Alles draait gratis op Cloudflare: Workers (100.000 verzoeken per dag) en D1 (5 GB). De mail gaat via de Microsoft 365-tenant van de vereniging.

## Elk jaar

1. Pas `seizoen.json` aan:
   - `jaar`;
   - `seizoen.van` en `seizoen.tot`;
   - `inschrijvingOpen`: vanaf die datum kunnen leden kiezen;
   - `feestdagen`: alleen feestdagen binnen het seizoen. Een feestdag door de week telt als weekenddienst;
   - `geenDienst`: dagen zonder dienst, bijvoorbeeld een clubfeest, als `{"2027-06-12": "Clubfeest"}`;
   - zo nodig `pakketten`, `tijden`, `beheerders` en `contact`.
2. Zet de ledenlijst klaar als `leden.csv`, met een kopregel en de kolommen `naam` en `email`, gescheiden door `;` of `,`. Andere kolommen worden genegeerd. Het bestand staat in `.gitignore` omdat er persoonsgegevens in staan; gooi het na de import weg.
3. Draai:

   ```powershell
   npm test
   ```

   ```powershell
   npm run leden:remote -- leden.csv
   ```

   ```powershell
   npm run deploy
   ```

Inschrijvingen van vorige jaren blijven in de database staan; elk seizoen telt los, op basis van `jaar`. Een nieuw lid halverwege het seizoen? Voeg hem toe aan de CSV en importeer opnieuw: de ledenlijst wordt vervangen en de inschrijvingen blijven staan.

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

Open daarna http://localhost:8787. Zonder Graph-secret worden mails niet verstuurd maar in de terminal getoond, inclusief de inloglink. `TEST_VANDAAG` in `.dev.vars` speelt een datum na, zodat de inschrijving lokaal al open is. Log in als een adres uit `beheerders` om `/beheer.html` te zien.

Bij de eerste `npm install` vraagt npm om de install-scripts van `esbuild` en `workerd` goed te keuren. Die staan al in `allowScripts` in `package.json`.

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
- **Leden zien geen namen bij bezette data**, alleen de havencommissie. Dat is een privacykeuze.
- **Alternatieven die zijn afgevallen:**
  - Microsoft Bookings en Forms/Power Automate kunnen de pakketregels niet afdwingen.
  - Google Apps Script met een Sheet zou een Google-account naast Microsoft 365 vragen en is lastiger te testen.
  - Socie (de ledenapp) kan wel agenda's, maar voor zover bekend geen pakketten.
