# Rishonim period preparation

Status: integrated as a candidate layer on the branch, 2026-12-24.
The core candidates (167 sages at 56 centers) are loaded by the live
map as the Rishonim period group (period_08, timeline to 1492),
clearly marked in the interface as candidates under source review,
not an approved edition. The earlier 308 links are unchanged, and
the graph does not load the candidate layer yet. The candidate list
is still unapproved working data: every row needs identity, years,
place, and teacher verification against sources before it can be
treated as an approved link. The former separate simulation page
redirects to the integrated map.

The full research reports behind this summary (definition and sources,
four regional surveys, data model and risks) are kept outside this
repository; this file is the English summary that belongs with the code.

## Proposed period boundary

- Core: **1038-1492**, from the end of the Geonim (Hai Gaon, Rabbeinu
  Gershom) to the expulsion from Spain.
- Tagged transition layer: up to the Shulchan Aruch / Rema era,
  roughly **1565-1571**, never silently mixed into the core.
- Overlapping opening: figures active before 1038 who continue past it,
  and late Geonim of the Land of Israel and Babylonia, are marked as a
  bridge and must not be duplicated against the existing 308 links.
- Regional endings differ: Ashkenaz, Italy, and the East do not end in
  1492 in the same sense as Spain. One uniform boundary versus
  region-specific boundaries is an open decision (see below).

## Candidate list

`data/rishonim-candidates.json` holds **486 candidate rows** (484
distinct Hebrew names; two cross-region duplicates were flagged and
would become one multi-place link each). Hebrew values are allowed
there because it is a data file under `data/`.

Rows by region (`region_slug`):

| Region | Rows |
| --- | --- |
| `france-ashkenaz` (northern France, Ashkenaz, England, early eastern Europe) | 141 |
| `italy-byzantium-ey` (Italy, Byzantium/Greece/Balkans, Land of Israel, Syria) | 139 |
| `east-egypt-maghreb-yemen` (post-Geonic Babylonia, Persia, Egypt, Maghreb, Yemen/Aden) | 111 |
| `spain-provence` | 95 |

Rows by approximate century (computed from the year fields; a sorting
aid, not a historical claim): 8th: 1, 9th: 9, 10th: 24, 11th: 67,
12th: 128, 13th: 131, 14th: 51, 15th: 64, 16th: 5, unclassified: 6.
Rows before 1038 are a bridge from the Geonim; 16th-century rows are
end-boundary markers. Neither group enters automatically.

Fit labels (`fit`) were assigned per region and are not yet normalized:
roughly 206 rows look like core links, about 74 are borderline
candidates, about 136 are card-note/context material, 24 are
works-layer only, about 22 are pre-1038 bridge, 12 are post-period
boundary, and 18 are Karaites for a separate layer. Normalizing this
vocabulary is part of stage 0 below.

Each row carries: `name_he`, `name_latin`, `birth_year`, `death_year`,
`floruit`, `places`, `beit_midrash`, `teachers`, `students`, `works`,
`source`, `source_url`, `confidence_identity`, `confidence_years`,
`confidence_place`, `fit`, `notes`, `region`, `region_slug`. Every row
has a source name and a source URL. Year and place strings are raw
research notes (ranges, alternatives, uncertainty), not normalized
values. The list contains 316 distinct raw place strings; that is not
316 approved cities. Place names need Hebrew/Latin normalization,
variant merging, and confidence-graded coordinates.

Source policy: Encyclopaedia Judaica and peer-reviewed scholarship are
the backbone; the 1901-1906 Jewish Encyclopedia is useful but dated on
years and identities. Primary sources (responsa, custom books,
chronicles, Geniza letters, manuscripts and catalogues) carry genre
and regional bias, and later generation-books are not independent
evidence when they copy each other. Wikipedia and summary sites were
used as road maps only; rows resting on them are marked low confidence
and need verification in a personal entry or edition before becoming
links. Follow-up infrastructure: the Cairo Geniza collections
(Friedberg/Princeton/Cambridge), Ktiv of the National Library of
Israel, responsa databases, Otzar HaHochma, HebrewBooks, and Sefaria
for text access.

Known weak spots needing extra checking: low-confidence rows, English
identities, early Krakow/Poland, Persia, and centers with no named
sage. Coverage gaps remain for small communities (Aragon, Romaniotes,
Persia, Tunis/Bejaia/Marrakech, 14th-15th century Damascus/Aleppo) and
for regional monographs not freely accessible online.

## Proposed data model

- Entities: person, place, beit midrash / center, tenure (person at a
  place or center over a span, allowing multiple seats and migrations),
  work, and relationship (explicit teacher, quotation, questioner,
  seat successor, family, colleague - kept distinct, never merged).
- Stable readable ids from the start, with a mapping if an id ever
  changes, as with the existing deep links.
- Assertions, not bare fields: each stored fact (identity, years,
  place, teacher) keeps its source and confidence, so disagreements
  between sources can be shown as source views instead of being
  silently resolved.
- Unknown years stay unknown: no invented years, coordinates, or
  teacher links to fill gaps. A documented gap beats a wrong link.
- Learner-facing surfaces show facts and source attribution only; no
  editorial language, item numbers, or internal codes. Editorial
  reasoning stays in editor reports outside the exhibit.
- Density: a shorter default year window for this period, city
  clusters without count numbers, and chart columns by super-region
  rather than by every beit midrash. The map stays worldwide; it is
  not restricted to the current region.

## Execution stages

0. Infrastructure: normalize candidates, source registry, identity and
   duplicate registry, stable ids, assertion model per field.
1. Core in all regions: about 80-120 central sages, full source check
   per link.
2. Standard expansion: about 250-400 links by region, beit midrash as
   an entity, multiple seats and migrations.
3. Layers: works, Karaites as an off-by-default toggle,
   rumors/colleagues/family on the card by default, worldwide
   territories gradually.

Each stage is accepted only with tests, data/presentation separation,
and phone and desktop checks, per `AGENTS.md`. The Rishonim data must
enter through the data layer (`src/data/`) like every other dataset;
until then `data/rishonim-candidates.json` is deliberately not
referenced by any loading or presentation code, and
`tests/rishonim-candidates.test.js` enforces that.

## Open decisions

1. End boundary: 1492, about 1515, or a transition layer to 1571?
2. Inclusion target: core 80-120, standard 250-400, or wide 600+?
3. Who is included: only heads of yeshivot and halakhic authors, or
   also philosophers, poets, kabbalists, grammarians, physician-sages?
4. Karaites: separate off-by-default layer, context cards only, or
   outside the map?
5. Learned women and documented boundary figures: link, card note, or
   context layer?
6. Works layer: from the core stage, or after the links?
7. Source-check depth before publishing each region: one encyclopedia
   entry, two independent sources, or a primary-source check for every
   teacher link?
8. Region order for the first implementation.

## Warning

This candidate list is not approved for publication. The live map and
graph never load it. The only exception is the separate simulation
page (rishonim-simulation.html), which is labeled in its interface as
a simulation for review with candidate data under source checking; it
shows core candidates for 1038-1492 on a world map with sample years
and example teacher links, and changes no live data. Do not treat any
row as a verified link without the stage-0 normalization and per-row
source checks above.
