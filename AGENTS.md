# Agent instructions

These rules are permanent project policy. They apply to every change, by a
human or an agent. The README summarizes them for readers; this file is the
canonical version.

## 1. English code and documentation

- All code, comments, identifiers, commit messages, and documentation
  (including this file and the README) are written in English only.
- Hebrew is allowed only where the content itself must be Hebrew:
  - user-facing UI strings, kept in `src/ui/strings.js` and in the static
    text of `index.html`;
  - data values under `data/` (names, labels, notes, and other content).
- Do not put Hebrew in comments, variable names, file names, or docs, even
  when quoting a UI string or a data value. Refer to it by its key or field
  name instead.
- A test enforces this (`tests/architecture.test.js`). If it fails, move the
  Hebrew string to `src/ui/strings.js` or to the data files; do not weaken
  the test.

## 2. Strict separation between data and presentation

The codebase has two layers with a one-way dependency:

- **Data layer** (`src/data/`): owns the raw data files, loads them, parses
  and validates them, and exposes normalized domain objects and pure queries
  (for example `activeTenures`). It knows the raw schemas (`*_he` fields,
  GeoJSON properties, CSV columns). It must not touch the DOM, `window`,
  MapLibre, CSS, or any presentation concern.
- **Presentation layer** (`src/main.js`, `src/config.js`, `src/ui/`,
  `src/style.css`, `index.html`): renders the map and panel. It consumes
  only the normalized domain objects from the data layer. It must not fetch
  or parse raw data files, and must not reference raw schema field names
  (for example `period_he`, `year_start_ce`, `name_he`).

Consequences:

- A change to a raw data file or its schema is absorbed in `src/data/` and
  must be invisible to the presentation layer, as long as the normalized
  domain objects keep their shape.
- A change to rendering, styling, or interaction must not require touching
  the data layer or the data files.
- Periods are identified by `periodId` everywhere outside the data layer;
  Hebrew period labels are data, resolved through the parsed periods.
- MapLibre sources are built by the presentation layer from domain objects,
  with minimal English-named properties used only for filtering and labels.
  Click handlers look the full domain object up by id instead of reading
  raw properties off map features.

## 3. Tests

- Add and maintain tests for every change. Tests live in `tests/` and run
  with no dependencies: `npm test` (Node's built-in test runner).
- The suite includes architecture tests that enforce rules 1 and 2 above,
  plus data tests that parse the real files under `data/` and check counts,
  referential integrity (periods, places), and query behavior.
- When you change a raw schema, update the parser and its tests in the same
  change. When you add a domain field, cover it with a test.
- CI (`.github/workflows/test.yml`) runs the suite on every push and pull
  request. Do not merge or push with a failing suite.

## 4. Clean front end, no unrequested features

- Keep the design clean and minimal. Do not add features, controls, panels,
  decorations, or behavior that the user did not explicitly ask for.
- Taking initiative means proposing: when you see a design improvement,
  propose it to the user and implement only what they approve. A proposal
  is not permission.
- Implement exactly what was requested or approved — no scope creep, no
  "while I was at it" improvements to the front end.
- If a request is unclear or you are unsure what the user wants, stop and
  ask for clarification before building. Do not guess at product or design
  decisions.

## 5. Works and looks good on phone and desktop

- Every front-end change must work and look good on both a phone-sized
  viewport and a desktop viewport. Neither is an afterthought.
- Check both before pushing: layout, panel size and scrolling, tap/click
  targets, map controls, popups, and the city card.
- Prefer responsive CSS over separate mobile/desktop code paths.

## Working agreements

- This is a static site with no build step, published by GitHub Pages from
  the `main` branch root. Keep it that way unless the owner decides
  otherwise; use native ES modules and vendored libraries (`vendor/`).
- Do not edit vendored files in `vendor/`; they are third-party code with
  their own licenses.
- Keep the GoatCounter analytics script in `index.html`.
- Asset references carry a shared `?v=` version (index.html and every
  module import). Bump it in all of them together on each front-end
  change; GitHub Pages caching otherwise mixes new HTML with old modules
  and breaks the site. A test enforces a single version.
- All front-end configuration and defaults live in `src/config.js` only.
  Do not hard-code a default (visibility, colors, timeline, initial
  toggles) in `main.js`, `index.html`, or CSS; read it from `CONFIG`.
- Before pushing, run `npm test`, serve the site locally
  (`python3 -m http.server 8000`), and check that the map, timeline,
  filters, active list, popups, and city cards still work — on both a
  phone-sized and a desktop viewport (rule 5). After pushing, verify the
  live site at https://giladh7.github.io/olam_harishonim/.
- Prefer checking a change on a side branch or pull request before merging
  to `main`, since `main` is what the live site serves.
