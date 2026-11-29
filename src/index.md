---
title: Home
heroTitel: Welkom
hero: haven.jpg
permalink: /
# De uitklapblokken. Een blok toevoegen: kopieer een titel/tekst-paar.
uitklap:
  - titel: Vrij invaren passanten
    tekst: Onze jachthaven ligt direct aan de Lek; u hoeft geen sluizen of bruggen door om ons te bereiken. Direct bij binnenkomst aan bakboord ligt een speciale steiger voor passanten. Vrije boxen, gemarkeerd met een groen bordje, zijn ook beschikbaar voor u als passant.
  - titel: Schone, goede sanitaire voorzieningen
    tekst: Ons clubhuis heeft schone en goede sanitaire voorzieningen. Als gast kunt u gratis gebruikmaken van de toiletten en douches.
  - titel: Winkels en de oude kern van Vreeswijk op loopafstand
    tekst: Vlak achter de jachthaven ligt winkelcentrum Hoog Zandveld, met onder meer een Kwalitaria-snackbar, een Action en een grote Albert Heijn. Ook de historische kern van Vreeswijk is op loopafstand, met een ijssalon en gezellige restaurants, zoals een pizzeria aan de oude havenkom. En natuurlijk ook interessant om te bezoeken is de Museumwerf, welke ook op loopafstand is.
  - titel: Lid worden?
    tekst: Jachthaven ZV de Lek is een gezellige vereniging met plaats voor zo'n 50 boten. We doen alles samen en verwachten dus ook inzet van onze leden bij haven- en kantinediensten en op de havenwerkdagen. Op dit moment is onze haven helemaal bezet, maar u kunt zich op de wachtlijst laten plaatsen voor het geval er een plek vrijkomt. Interesse? Kijk bij <a href="/contact/#vaste-ligplaats">Contact</a>.
---
# Welkom in de passanten- en verenigingshaven van ZV de Lek!

<p class="lead">Als passant bent u altijd van harte welkom aan onze passantensteiger. Kijk bij <a href="/passanten/">Passanten</a> voor meer informatie over aanmeren in onze haven.</p>

Met zo'n 50 leden beheren wij onze jachthaven in een voormalige veerhaven aan de noordzijde van de rivier de Lek, bij kilometerpaal 951. De ingang van onze jachthaven ligt direct naast het fietsveer tussen Nieuwegein en Vianen.

In deze getijdenhaven is plaats voor vaartuigen van klein tot groot: van visbootjes tot motorboten en zeilboten met een diepgang tot zo'n 2 meter. Voor passanten hanteren we een maximale lengte van {{ site.passanten.maxLengte }}.

<div class="ratio ratio-16x9 my-4">
<iframe class="rounded" src="https://www.youtube-nocookie.com/embed/{{ site.dronefilm }}" title="Dronebeelden van de haven van ZV de Lek" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe>
</div>

<div class="accordion my-4" id="uitklap">
{%- for blok in uitklap %}
  <div class="accordion-item">
    <h2 class="accordion-header">
      <button class="accordion-button collapsed" type="button" data-bs-toggle="collapse" data-bs-target="#blok{{ loop.index }}" aria-expanded="false" aria-controls="blok{{ loop.index }}">{{ blok.titel }}</button>
    </h2>
    <div id="blok{{ loop.index }}" class="accordion-collapse collapse" data-bs-parent="#uitklap">
      <div class="accordion-body">{{ blok.tekst | safe }}</div>
    </div>
  </div>
{%- endfor %}
</div>

<div class="card bg-body-tertiary border-0 my-4">
<div class="card-body">
<h2>Neem contact op!</h2>
<p>Mail ons op <a href="mailto:{{ site.email }}">{{ site.email }}</a> of bel tijdens de <button type="button" class="tip" data-bs-toggle="tooltip" data-bs-title="{% include 'havendienst.njk' %}">havendienst</button> naar <a href="tel:{{ site.telefoonLink }}">{{ site.telefoon }}</a>.</p>
<a class="btn btn-primary" href="/contact/">Contact en route</a>
</div>
</div>
