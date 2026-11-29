---
title: Leden
hero: haven-2.jpg
permalink: /leden/
---
# Voor leden

Deze pagina is voor leden van ZV de Lek.

<div class="card bg-body-tertiary border-0 my-4"><div class="card-body">
<h2>Haven- en kantinediensten</h2>
{% if site.dienstinschrijving %}
<p>Bekijk de planning en schrijf je in voor een dienst.</p>
<a class="btn btn-primary" href="{{ site.dienstinschrijving }}">Naar de dienstinschrijving</a>
{% else %}
<p class="mb-0">De nieuwe inschrijving voor haven- en kantinediensten komt binnenkort online. Tot die tijd regelt het bestuur de planning zoals je gewend bent.</p>
{% endif %}
</div></div>

{%- set docs = [] %}
{%- for doc in site.verenigingsdocumenten %}{% if doc.url %}{% set docs = (docs.push(doc), docs) %}{% endif %}{% endfor %}

<div class="card bg-body-tertiary border-0 my-4"><div class="card-body">
<h2>Verenigingsdocumenten</h2>
{% if docs.length %}
<div class="list-group">
{%- for doc in docs %}
<a class="list-group-item list-group-item-action" href="{{ doc.url }}">{{ doc.titel }} <span class="text-body-secondary">(pdf)</span></a>
{%- endfor %}
</div>
{% else %}
<p class="mb-0">De statuten en het Huishoudelijk Reglement komen hier binnenkort te staan. Heb je ze nu nodig, mail dan naar <a href="mailto:{{ site.email }}">{{ site.email }}</a>.</p>
{% endif %}
</div></div>
