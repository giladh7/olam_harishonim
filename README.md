# Generations map — Iggeret of Rav Sherira Gaon

A static project with no build step: HTML + CSS + JS. MapLibre GL 4.7.1 and
the Hebrew RTL text plugin are vendored in the project (`vendor/`, with their
license files), so there is no CDN dependency. The only external load is the
basemap tiles (OpenFreeMap). The live site is published by GitHub Pages from
the `main` branch: https://giladh7.github.io/olam_harishonim/

## Running locally

From this directory:

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

(Opening `index.html` directly as a file will not work — the browser blocks
local `fetch`.) With Node, `npx serve .` works the same way.

## Project rules for contributors and agents

The canonical version lives in [AGENTS.md](AGENTS.md). In short:

1. **English code and documentation.** All code, comments, identifiers, and
   docs are in English. Hebrew appears only where the content itself must be
   Hebrew: user-facing UI strings (`src/ui/strings.js`, static text in
   `index.html`) and data values under `data/`.
2. **Strict separation between data and presentation.** `src/data/` loads,
   parses, and validates the raw data and exposes normalized domain objects
   and pure queries; it never touches the DOM or MapLibre. The presentation
   layer (`src/main.js`, `src/config.js`, `src/ui/`, `src/style.css`) renders
   only those domain objects and never references raw schema fields. A schema
   change is absorbed in the data layer; a rendering change never touches
   the data.
3. **Tests.** Every change adds or updates tests in `tests/`. Run them with
   `npm test` (Node's built-in runner, no dependencies). Architecture tests
   enforce rules 1 and 2; data tests parse the real data files. CI runs the
   suite on every push and pull request.
4. **Clean front end, no unrequested features.** Keep the design clean and
   minimal; add only what the user explicitly asked for. Design
   improvements may be proposed on your own initiative, but implemented
   only after the user approves them. If a request is unclear, ask for
   clarification instead of guessing.
5. **Phone and desktop.** Every front-end change must work and look good on
   both a phone-sized and a desktop viewport; check both before pushing.

## Layout

```
index.html          map page shell and panel (static Hebrew UI text)
graph.html          teacher-student graph page (labels from src/ui/strings.js)
AGENTS.md           permanent instructions for agents and contributors
src/config.js       presentation config: basemap, center/zoom, period colors, year range
src/main.js         presentation: map, layers, filters, timeline, search, popups, city card
src/graph.js        presentation: teacher-student graph (DAG by default)
src/graph.css       graph page styling
src/ui/strings.js   Hebrew user-facing strings (the only Hebrew in src/)
src/ui/active-list.js, src/ui/city-card.js, src/ui/html.js
                    pure HTML builders, testable without a DOM
src/style.css       panel styling (RTL, mobile-friendly)
src/data/parse.js   parsers: raw GeoJSON/CSV/JSON -> normalized domain objects
src/data/queries.js pure queries over domain objects (e.g. tenures in a window)
src/data/groups.js  the three display period groups and their membership
src/data/load.js    loads the raw files and returns the parsed dataset
data/               places / tenures / transitions as GeoJSON, periods.csv,
                    cities.json, polities.json (schematic ruling territories),
                    geography.json (rivers and ancient region names),
                    graph.json (graph nodes and edges),
                    city-images/ (one embedded illustration file per city,
                    loaded only when that city card opens)
tests/              node:test suites (architecture, data, latency budgets)
vendor/             MapLibre GL + Hebrew RTL plugin (local, no CDN)
```

## What already works

- Three layers: places with labels, active sages (color by period group,
  size by `dateConfidence`), and transition arcs between centers.
- The seven raw periods collapse into three display groups: Tannaim,
  Amoraim, and Savoraim and Geonim together. Exilarchs join the group of
  their own years (see `src/data/groups.js`).
- A timeline slider that drags a 100-year window across -60 to 1038, with
  autoplay; filtering uses MapLibre `filter` expressions over properties
  derived from domain objects.
- A static vertical period-color legend on the side of the map, a
  collapsible list of sages active in the selected window (closed by
  default; click a sage to focus), Hebrew info popups referencing the
  paragraph in the Iggeret, and a settings section holding the optional
  toggles (period groups, transition arcs, place labels).
- One clean marker per place with active sages, with no number on it
  (its radius grows in quiet steps with the count). One click on a
  city (marker, invisible ring around it, or place name) lists the
  city sages of the selected year window; a double click opens the
  full city details, and the sages list carries a city-details
  button as a reliable fallback. Double-click zoom still works
  elsewhere. City clicks use pointer events on the whole map
  container rather than MapLibre click events: the library
  suppresses clicks after 3px of pointer movement and its
  listeners miss clicks that land on the sages popup covering
  the marker, both of which silently ate desktop double clicks.
  Place labels are thinned by collision at low zoom,
  busiest places first, and all appear when zoomed in.
- A schematic territory layer in printed-atlas style: deep muted
  semi-transparent ruling polities between the Land of Israel and
  Babylonia for the first year of the selected window, each with its
  name set large and quiet inside the territory (fading at close zoom)
  and a short card on tap (name, years, capital, one-line summary).
  The basemap is recolored warm at load — sand land, soft blue sea,
  shaded relief from the OpenFreeMap style's Natural Earth raster —
  with modern borders and basemap labels faded into the background. The polygons in `data/polities.json` are
  hand-drawn as one partition with a single shared border between
  neighbours and no overlapping fills, clipped to the coastline so
  no fill covers the sea (islands such as Cyprus are separate rings,
  never a colour bridge), with no long straight frame edges
  (all enforced by geometry tests),
  compared against historical maps of the
  region (Roman-Parthian, Byzantine-Sasanian, caliphate, and
  Fatimid-Buyid frontiers) and following the Mediterranean coast, the
  Euphrates and Tigris, the Taurus ridge, and the desert; the palette is
  deep and muted — dark teal, green, olive-yellow, sand-brown, dusty
  mauve — over the warm relief. They are explicitly labeled in
  the legend and card as schematic and approximate — not surveyed
  borders. Open border datasets were considered and not imported:
  historical-basemaps is GPL-3.0, work-in-progress, and about 1 MB per
  snapshot year; Cliopatria (CC BY 4.0) is a large worldwide file. The
  layer is on by default under every other layer and can be turned off
  in settings.
- A Mesopotamia geography layer: the Euphrates and Tigris drawn over
  the territories and under the cities, with their Hebrew names along
  the course, and the ancient region names (Aram Naharaim, Assyria,
  Babylonia) quiet between the rivers, fading at close zoom. The
  river lines in `data/geography.json` are hand-drawn, light, and
  follow the modern courses approximately; the ancient courses
  shifted over time, especially in the Babylonian plain. The map
  opens fitted to the region from the Land of Israel to Babylonia on
  phone and desktop, panning stays in a generous box around it, and
  crowded Babylonian place labels fan out to fixed sides at close
  zoom instead of colliding.
- Sage and city search in one box on the map (touch-friendly result list;
  selecting a sage flies to him, adjusts the year window, and opens his
  popup; selecting a city opens its card).
- City cards end with the city's sages across the generations, grouped by
  period; clicking a sage opens his popup on the map.
- Deep links: `?sage=<readable slug>&place=<place slug>&year=<year>` (legacy numeric ids still resolve) opens the
  map (and the graph) on that sage, city, and year. Links between the map
  and the graph stay plain.
- A teacher-student graph page (`graph.html`): clean DAG by default, one
  period open, generation-band rows by yeshiva columns, edge styles by
  link basis (explicit, derived, not clarified, next in the Iggeret list,
  colleague pair, rivalry, transmission and colleague layers off by
  default), touch search, and zoom. The graph shares the map design
  language: white translucent panels, the blue accent, collapsed
  advanced options, and the sage card as a bottom sheet on phones.

## Configuration

Every front-end default lives in one place: `src/config.js`. It holds the
basemap and viewport, period-group colors, the timeline range and window
size, and `CONFIG.defaults` — the initial state of everything the settings
section can change (place labels on, transition arcs off, all period
groups shown, active list collapsed). Change a default there, not in
`main.js` or `index.html`. Data locations and schemas belong to
`src/data/`; Hebrew UI text belongs to `src/ui/strings.js`.

## Natural extension points

- **Historical basemap**: replace `style` in `src/config.js` with your own
  vector style or other tiles. Note: the current basemap is OpenFreeMap
  (free, no API key), and place labels use
  `text-font: ["Noto Sans Regular"]` because that is the font its glyph
  server knows — if you switch basemaps, adapt `text-font` in `src/main.js`
  to the new provider's font, or the Hebrew labels will not render. The RTL
  plugin loaded at the top of `src/main.js` is required for correct Hebrew
  letter order.
- **Curved arcs**: transitions are straight lines in the data; for curves,
  compute intermediate points (for example with turf.js `bezierSpline`) in
  the data layer before the presentation layer builds the source.
- **Clustering**: add `cluster: true` to the tenures source when showing a
  wide year range.
- **Visual uncertainty**: `dateConfidence` and `locationConfidence` are
  available on domain objects — for example opacity or a halo by confidence
  level.
- **Updating data**: replace the files under `data/` with a new version from
  the data package. If the raw schema changes, update `src/data/parse.js`
  and its tests; the presentation layer should not need changes.

## Data notes

CE years (negative = BCE), WGS84 coordinates. Dates and locations are
approximate — see the data package README for confidence levels and limits.
308 links, 21 places, 67 place transitions in the chain, 588 graph edges. Geonim of
Pumbedita from Hai bar David (~890) onward appear in Baghdad (the Pumbedita
affiliation is institutional); the source-paragraph index is 0-based; the
generation order is list order, not necessarily chronology; the list of
Exilarchs is partial (gaps 508–730, 834–917).

## City data and illustrations

Clicking a place on the map (point or label), or a sage row in the active
list, opens a city card in the panel: illustration, period, years of Jewish
settlement, years as a Torah center, summary, key facts, confidence level,
and sources.

- `data/cities.json` — an object keyed by `place_id` for all 21 places:
  name, period, Jewish presence (with caveats), Torah-center years, summary,
  key facts, confidence, uncertainty note, illustration path and caption,
  and sources.
- Illustrations are embedded as data URIs, one file per city under
  `data/city-images/`, loaded only when that city card opens: 17
  illustrations for 16 places (Jerusalem in two views, ~50 and ~400 CE).
  `data/city-images.js` is a superseded stub kept because snapshot pushes
  cannot delete files.
  The five unidentified places have no image and show an uncertainty marker
  on the card instead.
- The illustrations were generated from historical-archaeological briefs and
  checked for obvious anachronisms, but they are conjectural reconstructions
  — especially the Babylonian cities (Nehardea, Pumbedita, Sura), whose
  yeshivas have no identified remains. The card caption says so. Do not
  present them as accurate documentation.
- Jewish-settlement and Torah-center years are approximate and caveated in
  the text itself; tenure ranges in the dataset are sometimes narrower than
  the actual span of Torah life.
