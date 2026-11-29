---
title: Contact
hero: contact.jpg
permalink: /contact/
---
# Contact

<div class="row g-3 my-3">
<div class="col-md-4">
<div class="card h-100 bg-body-tertiary border-0"><div class="card-body">
<h2>Adres</h2>
<p class="mb-0">{{ site.voluitNaam }}<br>{{ site.adres.straat }}<br>{{ site.adres.postcode }} {{ site.adres.plaats }}</p>
</div></div>
</div>
<div class="col-md-4">
<div class="card h-100 bg-body-tertiary border-0"><div class="card-body">
<h2>E-mail</h2>
<p><a href="mailto:{{ site.email }}">{{ site.email }}</a></p>
<p class="mb-0">Voor vragen, opmerkingen en het aanvragen van een ligplaats.</p>
</div></div>
</div>
<div class="col-md-4">
<div class="card h-100 bg-body-tertiary border-0"><div class="card-body">
<h2>Telefoon</h2>
<p><a href="tel:{{ site.telefoonLink }}">{{ site.telefoon }}</a></p>
<p class="mb-0">Bereikbaar tijdens de havendienst; daarbuiten kunt u de voicemail inspreken.</p>
</div></div>
</div>
</div>

**Havendienst.** {% include "havendienst.njk" %} Reserveren kan niet; kom gewoon langs of bel tijdens de havendiensttijden om te weten of er nog plek is.

**Bankrekening.** {{ site.iban }} t.n.v. ZV de Lek.

<iframe class="kaart-embed my-3" src="{{ site.kaart.embed }}" title="Kaart met de ligging van ZV de Lek" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>

<p><a href="{{ site.kaart.link }}">Open in Google Maps voor een routebeschrijving</a></p>

<h2 id="vaste-ligplaats">Vaste ligplaats</h2>

Wilt u in aanmerking komen voor een vaste ligplaats? Bedenk dan dat ZV de Lek een vereniging is: de leden zorgen samen voor de haven en het clubhuis, onder meer met haven- en kantinediensten en werkdagen.

Lees eerst de informatiewijzer voor niet-leden. Download daarna het aanvraagformulier en stuur of mail het ingevuld naar ons secretariaat.

<div class="list-group my-3">
{%- for doc in site.documenten %}
<a class="list-group-item list-group-item-action" href="{{ doc.url }}">{{ doc.titel }} <span class="text-body-secondary">(pdf)</span></a>
{%- endfor %}
</div>

<h2 id="tarieven">Tarieven</h2>

<div class="table-responsive">
<table class="table">
<thead>
<tr><th scope="col">Tarief</th><th scope="col">Eenheid</th>{% for jaar in site.tarieven.jaren %}<th scope="col" class="text-end">{{ jaar }}</th>{% endfor %}</tr>
</thead>
<tbody>
{%- for regel in site.tarieven.regels %}
<tr><th scope="row" class="fw-normal">{{ regel.omschrijving }}</th><td>{{ regel.eenheid }}</td>{% for jaar in site.tarieven.jaren %}<td class="text-end text-nowrap">{{ regel[jaar] }}</td>{% endfor %}</tr>
{%- endfor %}
</tbody>
</table>
</div>

<p class="small text-body-secondary">{{ site.tarieven.toelichting }}</p>
