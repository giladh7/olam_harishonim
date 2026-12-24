// Presentation layer: MapLibre map, panel, timeline, popups, city card.
//
// This file consumes only normalized domain objects from the data layer
// (src/data/). It never fetches or parses raw data files and never
// references raw schema fields. Hebrew text comes from src/ui/strings.js
// and from data values on the domain objects.

import { CONFIG } from "./config.js?v=34";
import { loadDataset, loadCityImage } from "./data/load.js?v=34";
import { illustrationStems } from "./data/parse.js?v=34";
import { PERIOD_GROUPS } from "./data/groups.js?v=34";
import { tenuresInWindow, indexById, searchDataset, citySages, citySagesInWindow, resolveSage, resolvePlaceId, politiesForYear } from "./data/queries.js?v=34";
import { STRINGS, formatYearRange, activeCountLabel, iggeretSourceLabel, polityLegendLabel, citySagesInWindowLabel } from "./ui/strings.js?v=34";
import { escapeHtml } from "./ui/html.js?v=34";
import { activeListHtml } from "./ui/active-list.js?v=34";
import { cityCardHtml } from "./ui/city-card.js?v=34";
import { chooseMapHit } from "./ui/hit-test.js?v=34";
import { aggregateActivePlaces } from "./ui/place-clusters.js?v=34";
import { createCityClickTracker } from "./ui/city-click.js?v=34";

const state = {
  windowStart: CONFIG.defaultWindowStart,
  groupIds: new Set(CONFIG.defaults.periodGroups),
  playing: false,
  timer: null,
  dataset: null,
  selectedSageId: null,
  selectedPlaceId: null,
  popup: null,
  showPolities: CONFIG.defaults.showPolities,
  polityEraKey: null,
  clustersByPlace: new Map(),
  hoverPlaceId: null,
};

// Deep link: ?sage=<readable slug>&place=<place slug>&year=<year>.
// Legacy person_XX_YYY / place_ ids still resolve. The same
// form works on the graph page. Links between the two pages stay plain.
const urlParams = new URLSearchParams(location.search);
function syncUrl() {
  const q = new URLSearchParams();
  if (state.selectedSageId) q.set("sage", state.selectedSageId);
  if (state.selectedPlaceId) q.set("place", state.selectedPlaceId.replace(/^place_/, ""));
  q.set("year", state.windowStart);
  history.replaceState(null, "", "?" + q.toString());
}
function clampWindowStart(year) {
  return Math.max(CONFIG.yearMin,
    Math.min(CONFIG.yearMax - CONFIG.windowSizeYears, year));
}

function groupColor(groupId) {
  return CONFIG.groupColors[groupId] || CONFIG.fallbackGroupColor;
}

function windowEnd() {
  return state.windowStart + CONFIG.windowSizeYears;
}

// MapLibre sources are derived from domain objects. Feature properties stay
// minimal and English-named: ids for lookups, plus the fields the filter
// and label expressions need. Full objects are looked up by id on click.
function placesSource(places, activeCounts = new Map()) {
  return {
    type: "FeatureCollection",
    features: places.map((place) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: place.coordinates },
      properties: {
        placeId: place.id,
        nameHe: place.nameHe,
        activeCount: activeCounts.get(place.id) || 0,
        // Label collision priority: busier places keep their label.
        sortKey: -(activeCounts.get(place.id) || 0),
        // Crowded Babylonian labels fan out to fixed sides.
        labelOffset: CONFIG.placeLabelOffsets[place.id] || [0, 0.7],
      },
    })),
  };
}

// One marker per place with active sages (see ui/place-clusters.js).
function clustersSource(clusters) {
  return {
    type: "FeatureCollection",
    features: clusters.map((cluster) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: cluster.coordinates },
      properties: {
        placeId: cluster.placeId,
        groupId: cluster.groupId,
        count: cluster.count,
      },
    })),
  };
}

function ringArea(ring) {
  return Math.abs(ring.reduce((sum, point, i) => {
    const next = ring[(i + 1) % ring.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0)) / 2;
}

function polityArea(polity) {
  // Exterior area minus holes (enclaves and gulfs).
  return polity.polygons.reduce((total, polygon) => total
    + ringArea(polygon[0])
    - polygon.slice(1).reduce((sum, hole) => sum + ringArea(hole), 0), 0);
}

function politiesSource(era) {
  return {
    type: "FeatureCollection",
    features: (era?.polities || []).map((polity) => ({
      type: "Feature",
      // One polygon per landmass: mainland plus islands, with
      // holes for enclaves and gulfs, never a colour bridge
      // across the sea.
      geometry: { type: "MultiPolygon", coordinates: polity.polygons },
      properties: {
        polityId: polity.id, color: polity.color,
        sortKey: -polityArea(polity),
      },
    })),
  };
}

function polityMarkersSource(era) {
  return {
    type: "FeatureCollection",
    features: (era?.polities || []).map((polity) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: polity.marker },
      properties: {
        polityId: polity.id, color: polity.color,
        labelHe: polity.labelHe,
        // Larger territories keep their name when labels collide.
        sortKey: -polityArea(polity),
      },
    })),
  };
}

function riversSource(geography) {
  return {
    type: "FeatureCollection",
    features: (geography?.rivers || []).map((river) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: river.line },
      properties: { riverId: river.id, nameHe: river.nameHe },
    })),
  };
}

function regionsSource(geography) {
  return {
    type: "FeatureCollection",
    features: (geography?.regions || []).map((region) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: region.marker },
      properties: { regionId: region.id, nameHe: region.nameHe },
    })),
  };
}

function transitionsSource(transitions) {
  return {
    type: "FeatureCollection",
    features: transitions.map((transition) => ({
      type: "Feature",
      geometry: { type: "LineString", coordinates: transition.coordinates },
      properties: {
        transitionId: transition.id,
        groupId: transition.groupId,
        fromStartYear: transition.fromStartYear,
        toEndYear: transition.toEndYear,
      },
    })),
  };
}

async function init() {
  // Hebrew/Arabic labels require the RTL text plugin (MapLibre before 6.9).
  // It is vendored in the project (vendor/) so Hebrew rendering does not
  // depend on an external CDN. Wait for it before creating the map,
  // otherwise labels are shaped in reverse.
  try {
    if (maplibregl.getRTLTextPluginStatus?.() === "unavailable") {
      await maplibregl.setRTLTextPlugin("vendor/mapbox-gl-rtl-text.js", false);
    }
  } catch (e) { console.warn("RTL text plugin failed to load", e); }

  const map = new maplibregl.Map({
    container: "map",
    style: CONFIG.style,
    center: CONFIG.center,
    zoom: CONFIG.zoom,
    minZoom: CONFIG.minZoom,
    maxZoom: CONFIG.maxZoom,
    renderWorldCopies: CONFIG.renderWorldCopies,
    // Double click is handled manually below: on a city it opens
    // city details, elsewhere it zooms. The built-in handler
    // would zoom first and move the city away from the pointer.
    doubleClickZoom: false,
    // Explicitly no maxBounds: panning is never region-locked.
  });
  map.addControl(new maplibregl.NavigationControl(), "top-left");
  map.addControl(new maplibregl.ScaleControl(), "bottom-left");

  const datasetPromise = loadDataset();

  function groupColorExpression() {
    return [
      "match", ["get", "groupId"],
      ...PERIOD_GROUPS.flatMap((group) => [group.id, groupColor(group.id)]),
      CONFIG.fallbackGroupColor,
    ];
  }

  function groupFilter() {
    return ["in", ["get", "groupId"], ["literal", [...state.groupIds]]];
  }
  // Territories follow the first year of the selected window.
  function currentPolityEra() {
    return state.dataset
      ? politiesForYear(state.dataset.polities, state.windowStart) : null;
  }
  function updatePolities() {
    const era = currentPolityEra();
    const key = era ? `${era.startYear}-${era.endYear}` : "none";
    if (key !== state.polityEraKey) {
      state.polityEraKey = key;
      map.getSource("polities")?.setData(politiesSource(era));
      map.getSource("polity-markers")?.setData(polityMarkersSource(era));
    }
    renderLegend();
  }
  // The place ring is invisible until hover or selection; the hit
  // area itself is computed from distances in the click handler.
  function refreshRingHighlight() {
    if (!map.getLayer("place-ring-highlight")) return;
    const ids = [state.hoverPlaceId, state.selectedPlaceId].filter(Boolean);
    map.setFilter("place-ring-highlight",
      ["in", ["get", "placeId"], ["literal", ids]]);
  }
  function applyFilters() {
    if (!state.dataset) { renderActiveList(); updatePolities(); return; }
    const active = tenuresInWindow(
      state.dataset.tenures, state.windowStart, windowEnd(), state.groupIds);
    const clusters = aggregateActivePlaces(active);
    state.clustersByPlace = new Map(clusters.map((c) => [c.placeId, c]));
    renderActiveList(active);
    updatePolities();
    map.getSource("place-clusters")?.setData(clustersSource(clusters));
    map.getSource("places")?.setData(placesSource(
      state.dataset.places,
      new Map(clusters.map((c) => [c.placeId, c.count]))));
    if (!map.getLayer("transitions")) return;
    // A transition shows when its span overlaps the selected window.
    map.setFilter("transitions", ["all",
      ["<=", ["get", "fromStartYear"], windowEnd()],
      [">=", ["get", "toEndYear"], state.windowStart],
      groupFilter(),
    ]);
  }

  function renderActiveList(active) {
    if (!state.dataset) return;
    active = active || tenuresInWindow(
      state.dataset.tenures, state.windowStart, windowEnd(), state.groupIds);
    document.getElementById("year-label").textContent =
      formatYearRange(state.windowStart, windowEnd());
    document.getElementById("active-label").textContent = activeCountLabel(active.length);
    document.getElementById("active-toggle-label").textContent = activeCountLabel(active.length);
    document.getElementById("active-list").innerHTML = activeListHtml(active, groupColor);
    // The Rishonim layer is candidate data under source review;
    // say so whenever the selected window reaches it.
    const note = document.getElementById("rishonim-note");
    if (note) {
      const show = state.groupIds.has("rishonim") && windowEnd() > 1038
        && active.some((tenure) => tenure.candidate);
      note.hidden = !show;
      note.textContent = STRINGS.rishonimCandidateNote;
    }
    document.querySelectorAll("#active-list li").forEach((li) => {
      li.addEventListener("click", () => selectSage(li.dataset.sage, true));
    });
  }

  const cityImageCache = new Map();
  function ensureCityImages(city) {
    // Each illustration loads only when its own city card opens.
    return Promise.all(illustrationStems(city).map((stem) => {
      if (!cityImageCache.has(stem)) {
        cityImageCache.set(stem, loadCityImage(stem)
          .catch((error) => {
            console.warn("city image failed to load", error);
            return "";
          }));
      }
      return cityImageCache.get(stem).then((src) => {
        const image = city.illustrations.find(
          (candidate) => candidate.path.includes(stem));
        if (src && image) image.src = src;
      });
    }));
  }

  async function openCityCard(placeId) {
    const city = state.dataset?.cities[placeId];
    const el = document.getElementById("city-card");
    if (!city || !el) return;
    state.selectedPlaceId = placeId;
    refreshRingHighlight();
    await ensureCityImages(city);
    if (state.selectedPlaceId !== placeId) return;
    el.innerHTML = cityCardHtml(
      city, citySages(state.dataset.tenures, placeId), groupColor);
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    el.querySelectorAll(".city-sage").forEach((button) =>
      button.addEventListener("click", () => selectSage(button.dataset.sage, true)));
    document.getElementById("city-close").addEventListener("click", () => {
      el.hidden = true;
      if (state.selectedPlaceId === placeId) state.selectedPlaceId = null;
      refreshRingHighlight();
      syncUrl();
    });
    syncUrl();
  }

  function sagePopup(tenure) {
    if (state.popup) state.popup.remove();
    const source = tenure.candidate
      ? `${STRINGS.rishonimCandidateNote} · ${STRINGS.rishonimSourceLabel}: ${tenure.source || ""}`
      : tenure.sourceParagraph >= 0 && tenure.sourceParagraphHe
        ? iggeretSourceLabel(tenure.sourceParagraphHe)
        : STRINGS.notFromIggeret;
    const works = tenure.candidate && tenure.works
      ? `<br><small>${escapeHtml(STRINGS.rishonimWorksLabel)}: ${escapeHtml(tenure.works)}</small>` : "";
    state.popup = new maplibregl.Popup({ offset: 10 })
      .setLngLat(tenure.coordinates)
      .setHTML(`<div dir="rtl"><b>${escapeHtml(tenure.nameHe)}</b><br>
        ${escapeHtml(tenure.periodLabelHe)} · ${escapeHtml(tenure.roleHe)}<br>${escapeHtml(tenure.placeLabelHe)}, ${escapeHtml(formatYearRange(tenure.startYear, tenure.endYear))}<br>
        <small>${escapeHtml(tenure.notes || "")}</small>${works}<br>
        <small>${escapeHtml(source)}</small></div>`)
      .addTo(map);
    state.popup.on("close", () => {
      if (state.selectedSageId === tenure.slug) {
        state.selectedSageId = null;
        syncUrl();
      }
    });
  }

  function selectSage(key, fly = false) {
    const tenure = state.dataset ? resolveSage(state.dataset.tenures, key) : null;
    if (!tenure) return false;
    state.selectedSageId = tenure.slug || tenure.personId;
    state.selectedPlaceId = tenure.placeId || null;
    refreshRingHighlight();
    if (tenure.placementStartYear < state.windowStart
        || tenure.placementEndYear > state.windowStart + CONFIG.windowSizeYears) {
      state.windowStart = clampWindowStart(tenure.placementStartYear);
      yearInput.value = state.windowStart;
      paintWindowBand();
    }
    if (!state.groupIds.has(tenure.groupId)) {
      state.groupIds.add(tenure.groupId);
      document.querySelectorAll("#settings-periods input").forEach((cb) => {
        if (cb.value === tenure.groupId) cb.checked = true;
      });
    }
    applyFilters();
    if (fly) {
      map.flyTo({
        center: tenure.coordinates,
        zoom: Math.max(map.getZoom(), CONFIG.selectedZoom),
      });
    }
    sagePopup(tenure);
    syncUrl();
    return true;
  }

  function goToPlace(placeId) {
    const tenure = state.dataset.tenures.find((t) => t.placeId === placeId);
    state.selectedSageId = null;
    if (tenure) {
      map.flyTo({
        center: tenure.coordinates,
        zoom: Math.max(map.getZoom(), CONFIG.selectedZoom),
      });
    }
    openCityCard(placeId);
  }

  // Touch-friendly search: typing shows a result list under the input;
  // tapping a result selects it. (A datalist does not work reliably on
  // phones, especially in in-app browsers.)
  function buildSearch() {
    const input = document.getElementById("search");
    const results = document.getElementById("search-results");
    if (!input || !results) return;
    let current = [];
    const hide = () => { results.hidden = true; };
    const choose = (result) => {
      hide();
      input.blur();
      if (!result) return;
      if (result.kind === "sage") selectSage(result.tenure.personId, true);
      else goToPlace(result.city.placeId);
    };
    input.addEventListener("input", () => {
      current = searchDataset(state.dataset, input.value, CONFIG.searchMaxResults);
      if (!current.length) { hide(); return; }
      results.innerHTML = current.map((result, i) => result.kind === "sage"
        ? `<button type="button" role="option" data-i="${i}"><b>${escapeHtml(result.tenure.nameHe)}</b> · ${escapeHtml(result.tenure.placeLabelHe)} <span class="years">${escapeHtml(formatYearRange(result.tenure.startYear, result.tenure.endYear))}</span></button>`
        : `<button type="button" role="option" data-i="${i}"><b>${escapeHtml(result.city.nameHe)}</b></button>`).join("");
      results.hidden = false;
      results.querySelectorAll("button").forEach((button) =>
        button.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          choose(current[+button.dataset.i]);
        }));
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "Enter") choose(current[0]);
      if (event.key === "Escape") hide();
    });
    input.addEventListener("blur", () => setTimeout(hide, 150));
  }

  datasetPromise.then((dataset) => {
    state.dataset = dataset;
    const yearParam = parseInt(urlParams.get("year"), 10);
    if (!Number.isNaN(yearParam)) {
      state.windowStart = clampWindowStart(yearParam);
      yearInput.value = state.windowStart;
      paintWindowBand();
    }
    renderActiveList();
    buildSearch();
    // A deep link into the Rishonim centuries opens on the whole
    // Mediterranean world, Spain to Babylonia, not only the
    // Land of Israel to Babylonia opening view.
    if (state.windowStart > 1038 && !urlParams.get("sage")) {
      map.flyTo({ center: CONFIG.simulation.center,
        zoom: CONFIG.simulation.zoom });
    }
    const sageParam = urlParams.get("sage");
    const placeParam = urlParams.get("place");
    if (sageParam && selectSage(sageParam, true)) { /* sage opened */ }
    else if (placeParam && resolvePlaceId(dataset, placeParam)) goToPlace(resolvePlaceId(dataset, placeParam));
    else syncUrl();
  }).catch((error) => console.warn("dataset failed to load", error));

  // Warm historical-atlas styling over the quiet Positron basemap:
  // sand land, soft blue sea, shaded relief from the style's own
  // Natural Earth raster source (already declared, unused by
  // Positron), faded modern borders and basemap labels. Every step
  // is guarded, so a changed upstream style degrades to the plain
  // basemap instead of breaking the map.
  function styleBasemap() {
    const colors = CONFIG.basemapColors;
    const paint = (layer, property, value) => {
      try {
        if (map.getLayer(layer)) map.setPaintProperty(layer, property, value);
      } catch (e) { /* upstream style changed; keep its default */ }
    };
    paint("background", "background-color", colors.land);
    paint("water", "fill-color", colors.water);
    paint("waterway", "line-color", colors.waterway);
    for (const layer of ["park", "landcover_wood", "landuse_residential"]) {
      paint(layer, "fill-color", colors.green);
    }
    for (const layer of ["boundary_2", "boundary_3", "boundary_disputed"]) {
      paint(layer, "line-opacity", colors.boundaryOpacity);
    }
    // Shaded relief under the water and landcover fills, like the
    // printed atlas: terrain first, territories and cities above.
    try {
      if (map.getSource("ne2_shaded") && !map.getLayer("relief")) {
        map.addLayer({
          id: "relief", type: "raster", source: "ne2_shaded",
          maxzoom: 9,
          paint: {
            "raster-opacity": colors.reliefOpacity,
            "raster-saturation": -0.18, // warm relief
            "raster-contrast": -0.06,
            "raster-fade-duration": 300,
          },
        }, map.getLayer("park") ? "park" : undefined);
      }
    } catch (e) { console.warn("relief layer unavailable", e); }
    // Basemap labels stay in the background; our own labels are
    // added after this and keep full strength.
    for (const layer of map.getStyle().layers) {
      if (layer.type === "symbol") {
        paint(layer.id, "text-opacity", colors.labelOpacity);
        paint(layer.id, "text-halo-color", colors.labelHalo);
      }
    }
  }

  map.on("load", async () => {
    styleBasemap();
    const dataset = await datasetPromise;
    state.dataset = dataset;
    const placesById = indexById(dataset.places);
    const colorExpression = groupColorExpression();

    map.addSource("places", { type: "geojson", data: placesSource(dataset.places) });
    map.addSource("place-clusters", { type: "geojson", data: clustersSource([]) });
    map.addSource("transitions", { type: "geojson", data: transitionsSource(dataset.transitions) });
    const initialEra = politiesForYear(dataset.polities, state.windowStart);
    state.polityEraKey = initialEra
      ? `${initialEra.startYear}-${initialEra.endYear}` : "none";
    map.addSource("polities", { type: "geojson", data: politiesSource(initialEra) });
    map.addSource("polity-markers", { type: "geojson", data: polityMarkersSource(initialEra) });
    map.addSource("rivers", { type: "geojson", data: riversSource(dataset.geography) });
    map.addSource("regions", { type: "geojson", data: regionsSource(dataset.geography) });

    // Schematic territories first, under every other layer: soft
    // deep muted fill, dashed outline in the polity color to
    // signal approximate borders.
    const polityVisibility = state.showPolities ? "visible" : "none";
    map.addLayer({
      id: "polities", type: "fill", source: "polities",
      layout: { visibility: polityVisibility, "fill-sort-key": ["get", "sortKey"] },
      paint: {
        "fill-color": ["get", "color"],
        "fill-opacity": CONFIG.polityFillOpacity,
        "fill-opacity-transition": { duration: 500 },
      },
    });
    map.addLayer({
      id: "polity-outlines", type: "line", source: "polities",
      layout: { visibility: polityVisibility },
      paint: {
        "line-color": ["get", "color"], "line-width": 1.4,
        "line-opacity": CONFIG.polityOutlineOpacity,
        "line-dasharray": [4, 2],
      },
    });

    // Mesopotamia geography over the territories, under the cities:
    // the Euphrates and Tigris with Hebrew names along their course,
    // and the ancient region names quiet between the rivers. The
    // academies sit on these rivers, so the rivers carry the eye.
    map.addLayer({
      id: "rivers", type: "line", source: "rivers",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": CONFIG.riverColor,
        "line-width": CONFIG.riverWidth,
        "line-opacity": CONFIG.riverOpacity,
      },
    });
    map.addLayer({
      id: "river-labels", type: "symbol", source: "rivers",
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 320,
        "text-field": ["get", "nameHe"],
        "text-font": ["Noto Sans Bold"],
        "text-size": CONFIG.riverLabelSize,
        "text-allow-overlap": false,
        "text-ignore-placement": false,
      },
      paint: {
        "text-color": "#33617f",
        "text-halo-color": "rgba(247,239,220,0.85)",
        "text-halo-width": 1.2,
      },
    });
    map.addLayer({
      id: "region-labels", type: "symbol", source: "regions",
      layout: {
        "text-field": ["get", "nameHe"],
        "text-font": ["Noto Sans Bold"],
        "text-size": CONFIG.regionLabelSize,
        "text-letter-spacing": 0.06,
        "text-anchor": "center",
        "text-allow-overlap": false,
        "text-ignore-placement": false,
      },
      paint: {
        "text-color": CONFIG.regionLabelColor,
        "text-opacity": CONFIG.regionLabelOpacity,
        "text-halo-color": "rgba(255,250,235,0.75)",
        "text-halo-width": 1.3,
      },
    });

    // Transition arcs between centers (below the points).
    map.addLayer({
      id: "transitions", type: "line", source: "transitions",
      layout: { visibility: CONFIG.defaults.showTransitionArcs ? "visible" : "none" },
      paint: {
        "line-color": colorExpression, "line-width": 1.6,
        "line-opacity": 0.55, "line-dasharray": [2, 1.5],
      },
    });
    // Marker hierarchy, quietest first: polity dot, inactive place
    // dot (close zoom only), place label, one active-sages marker per
    // place, and a place ring that shows only on hover
    // or selection. Nothing permanent competes with the sages.
    const placeVisibility = CONFIG.defaults.showPlaceLabels ? "visible" : "none";
    map.addLayer({
      id: "polity-markers", type: "circle", source: "polity-markers",
      layout: { visibility: polityVisibility },
      paint: {
        "circle-radius": CONFIG.polityMarkerRadius,
        "circle-color": "#ffffff", "circle-opacity": 0.9,
        "circle-stroke-color": ["get", "color"], "circle-stroke-width": 1.2,
      },
    });
    // The polity name, large and quiet inside its territory, as in a
    // printed historical atlas. It fades at close zoom so city and
    // sage detail stays in front; tapping it opens the polity card.
    map.addLayer({
      id: "polity-labels", type: "symbol", source: "polity-markers",
      layout: {
        visibility: polityVisibility,
        "text-field": ["get", "labelHe"],
        "text-font": ["Noto Sans Bold"],
        "text-size": CONFIG.polityLabelSize,
        "text-letter-spacing": 0.04,
        "text-anchor": "center",
        "text-offset": [0, -1.1],
        "text-allow-overlap": false,
        "text-ignore-placement": false,
        "symbol-sort-key": ["get", "sortKey"],
      },
      paint: {
        "text-color": CONFIG.polityLabelColor,
        "text-opacity": CONFIG.polityLabelOpacity,
        "text-halo-color": CONFIG.polityLabelHalo,
        "text-halo-width": 1.6,
      },
    });
    map.addLayer({
      id: "places", type: "circle", source: "places",
      minzoom: CONFIG.placeLabelAllZoom,
      layout: { visibility: placeVisibility },
      paint: {
        "circle-radius": 2, "circle-color": "#ffffff",
        "circle-opacity": 0.85,
        "circle-stroke-color": "#6b543a", "circle-stroke-width": 0.8,
        "circle-stroke-opacity": 0.7,
      },
    });
    // Labels: low zoom shows only places with active sages, thinned by
    // collision with busier places first; close zoom shows every place.
    // The font must be one the basemap glyph server knows (OpenFreeMap:
    // Noto Sans), otherwise labels do not load.
    const labelLayout = {
      visibility: placeVisibility,
      "text-field": ["get", "nameHe"],
      "text-font": ["Noto Sans Regular"],
      "text-anchor": "top",
      "text-allow-overlap": false,
      "text-ignore-placement": false,
      "symbol-sort-key": ["get", "sortKey"],
    };
    map.addLayer({
      id: "place-labels-active", type: "symbol", source: "places",
      maxzoom: CONFIG.placeLabelAllZoom,
      filter: [">", ["get", "activeCount"], 0],
      layout: { ...labelLayout, "text-size": 12, "text-offset": [0, 0.8] },
      paint: {
        "text-color": CONFIG.placeLabelColor,
        "text-halo-color": CONFIG.placeLabelHalo, "text-halo-width": 1.4,
      },
    });
    map.addLayer({
      id: "place-labels", type: "symbol", source: "places",
      minzoom: CONFIG.placeLabelAllZoom,
      layout: { ...labelLayout, "text-size": 13,
        "text-offset": ["get", "labelOffset"] },
      paint: {
        "text-color": CONFIG.placeLabelColor,
        "text-halo-color": CONFIG.placeLabelHalo, "text-halo-width": 1.4,
      },
    });
    // One clean marker per place with active sages, no number on it;
    // radius grows in quiet steps with the count, color by the
    // dominant period group at the place.
    map.addLayer({
      id: "place-clusters", type: "circle", source: "place-clusters",
      paint: {
        "circle-radius": ["step", ["get", "count"],
          CONFIG.clusterRadiusSingle, 2, CONFIG.clusterRadiusFew,
          6, CONFIG.clusterRadiusMany],
        "circle-color": colorExpression,
        "circle-opacity": 0.94,
        "circle-stroke-color": "#f7efdc", "circle-stroke-width": 1.2,
      },
    });
    // Hover/selection ring only; the clickable ring area around a
    // marker is computed from distances, not drawn.
    map.addLayer({
      id: "place-ring-highlight", type: "circle", source: "places",
      filter: ["in", ["get", "placeId"], ["literal", []]],
      paint: {
        "circle-radius": CONFIG.placeRingRadius,
        "circle-color": "#444444", "circle-opacity": 0,
        "circle-stroke-color": "#444444", "circle-stroke-width": 1.4,
        "circle-stroke-opacity": 0.65,
      },
    });

    // Double click on a city: the full city details card, with the
    // illustration and the all-generations sages list at its bottom.
    const openPlaceDetails = (place, lngLat) => {
      if (state.popup) state.popup.remove();
      if (state.dataset.cities[place.id]) { openCityCard(place.id); return; }
      state.selectedPlaceId = place.id;
      refreshRingHighlight();
      state.popup = new maplibregl.Popup({ offset: 10 })
        .setLngLat(lngLat || place.coordinates)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(place.nameHe)}</b> (${escapeHtml(place.nameEn)})<br>
          ${escapeHtml(place.modernName)}<br><small>${escapeHtml(place.identificationNote)}</small></div>`)
        .addTo(map);
      syncUrl();
    };
    const openPolity = (polity) => {
      if (state.popup) state.popup.remove();
      state.popup = new maplibregl.Popup({ offset: 10 })
        .setLngLat(polity.marker)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(polity.nameHe)}</b><br>
          ${escapeHtml(polity.yearsHe)} · ${escapeHtml(STRINGS.polityCapital)}: ${escapeHtml(polity.capitalHe)}<br>
          ${escapeHtml(polity.summaryHe)}<br>
          <small>${escapeHtml(dataset.polities.noteHe)}</small></div>`)
        .addTo(map);
    };
    // Single click on a city: its sages in the selected year
    // window only. Tapping a sage opens that sage; the hint points
    // to the double click for full city details.
    const openCitySages = (place) => {
      if (state.popup) state.popup.remove();
      state.selectedPlaceId = place.id;
      refreshRingHighlight();
      const sages = citySagesInWindow(dataset.tenures, place.id,
        state.windowStart, windowEnd(), state.groupIds);
      const list = sages.length
        ? `<div class="sage-picker">${sages.map((sage) =>
            `<button type="button" data-sage="${escapeHtml(sage.personId)}">${escapeHtml(sage.nameHe)} <span class="years">${escapeHtml(formatYearRange(sage.startYear, sage.endYear))}</span></button>`).join("")}</div>`
        : `<div>${escapeHtml(STRINGS.noCitySagesInWindow)}</div>`;
      state.popup = new maplibregl.Popup({ offset: 10 })
        .setLngLat(place.coordinates)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(
          citySagesInWindowLabel(place.nameHe, sages.length,
            state.windowStart, windowEnd()))}</b>
          ${list}
          <button type="button" class="city-details-button" data-city-details>${escapeHtml(STRINGS.cityDetailsButton)}</button>
          <small>${escapeHtml(STRINGS.doubleClickCityHint)}</small></div>`)
        .addTo(map);
      state.popup.getElement()?.querySelectorAll("[data-sage]")
        .forEach((button) => button.addEventListener("click",
          () => selectSage(button.dataset.sage)));
      state.popup.getElement()?.querySelector("[data-city-details]")
        ?.addEventListener("click", () => openPlaceDetails(place));
      syncUrl();
    };
    // Nearest candidate of each kind, by screen distance. Computed
    // from domain objects, so invisible hit areas need no drawn layer.
    const nearestOf = (items, point) => items
      .map((item) => {
        const p = map.project(item.coordinates);
        return { item, distance: Math.hypot(p.x - point.x, p.y - point.y) };
      })
      .sort((a, b) => a.distance - b.distance)[0] || null;
    const hitAt = (point) => {
      const cluster = nearestOf([...state.clustersByPlace.values()], point);
      const place = nearestOf(dataset.places, point);
      const labelLayers = ["place-labels-active", "place-labels"]
        .filter((layer) => map.getLayer(layer));
      const label = labelLayers.length
        ? map.queryRenderedFeatures(point, { layers: labelLayers })[0] || null
        : null;
      const polity = state.showPolities
        ? nearestOf((currentPolityEra()?.polities || [])
            .map((candidate) => ({ ...candidate, coordinates: candidate.marker })),
          point)
        : null;
      const polityLabel = state.showPolities && map.getLayer("polity-labels")
        ? map.queryRenderedFeatures(point, { layers: ["polity-labels"] })[0] || null
        : null;
      const hit = chooseMapHit({
        clusterDistance: cluster?.distance ?? null,
        placeDistance: place?.distance ?? null,
        labelHit: Boolean(label),
        polityDistance: polity?.distance ?? null,
        polityLabelHit: Boolean(polityLabel),
      }, CONFIG);
      const polityHit = polityLabel
        ? { item: (currentPolityEra()?.polities || [])
            .find((candidate) => candidate.id === polityLabel.properties.polityId) }
        : polity;
      return { hit, cluster, place, label, polity: polityHit };
    };
    // City clicks: one click (marker center, ring, or label) shows
    // the city sages of the selected window after a short wait; a
    // second click on the same city within the delay opens the
    // full city details. The wait is what tells the two apart, on
    // phone taps and desktop clicks alike.
    //
    // This deliberately does not use MapLibre click/dblclick
    // events. Two failure modes ate desktop double clicks: the
    // library suppresses its click event when the pointer moves
    // 3px or more between press and release (easy on a small
    // marker), and its listeners sit on the canvas container, so
    // once the sages popup opened over the marker the second
    // click landed on the popup and never reached the map.
    // Pointer events on the whole map container bubble up from
    // the popup too, and the movement tolerance is wider.
    const cityPlaceOf = ({ hit, cluster, place, label }) => {
      if (hit === "sages" && cluster) {
        return placesById.get(cluster.item.placeId) || null;
      }
      if (hit === "place") {
        return label ? placesById.get(label.properties.placeId)
          : place?.item || null;
      }
      return null;
    };
    const cityClicks = createCityClickTracker({
      delayMs: CONFIG.cityDoubleClickMs,
      graceMs: CONFIG.cityDetailsGraceMs,
      dedupeMs: CONFIG.cityDetailsDedupeMs,
      onSages: (placeId) => {
        const place = placesById.get(placeId);
        if (place) openCitySages(place);
      },
      onDetails: (placeId) => {
        const place = placesById.get(placeId);
        if (place) openPlaceDetails(place);
      },
    });
    const container = map.getContainer();
    const pointOf = (event) => {
      const rect = container.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const isControlTarget = (event) => event.target.closest?.(
      "button, a, input, select, textarea, .maplibregl-ctrl");
    let press = null;
    container.addEventListener("pointerdown", (event) => {
      if (event.isPrimary && event.button === 0) {
        press = { id: event.pointerId, x: event.clientX,
          y: event.clientY, atMs: performance.now() };
      }
    });
    container.addEventListener("pointerup", (event) => {
      const started = press;
      press = null;
      if (!started || started.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - started.x,
          event.clientY - started.y) > CONFIG.cityClickMoveTolerancePx) {
        return; // a drag or pinch, not a click
      }
      if (isControlTarget(event)) return;
      const result = hitAt(pointOf(event));
      const cityPlace = cityPlaceOf(result);
      if (cityPlace) {
        cityClicks.click(cityPlace.id);
      } else if (!event.target.closest?.(".maplibregl-popup")) {
        cityClicks.cancel();
        if (result.hit === "polity" && result.polity) {
          openPolity(result.polity.item);
        }
      }
    });
    container.addEventListener("pointercancel", () => { press = null; });
    // The browser dblclick is a backup path: it still fires when
    // both pointer releases were swallowed, and it bubbles from
    // the popup covering the marker. The tracker deduplicates it
    // against the click/click sequence. Everywhere except on a
    // city, double click zooms (shift zooms out), replacing the
    // disabled built-in handler.
    container.addEventListener("dblclick", (event) => {
      if (isControlTarget(event)) return;
      const point = pointOf(event);
      const cityPlace = cityPlaceOf(hitAt(point));
      if (cityPlace) {
        event.preventDefault();
        cityClicks.doubleClick(cityPlace.id);
      } else if (!event.target.closest?.(".maplibregl-popup")) {
        event.preventDefault();
        map.easeTo({
          center: map.unproject(point),
          zoom: map.getZoom() + (event.shiftKey ? -1 : 1),
          duration: 300,
        });
      }
    });
    map.on("mousemove", (e) => {
      const { hit, cluster, place } = hitAt(e.point);
      const hoverId = hit === "sages" ? cluster?.item.placeId
        : hit === "place" ? place?.item.id : null;
      if (hoverId !== state.hoverPlaceId) {
        state.hoverPlaceId = hoverId;
        refreshRingHighlight();
      }
      map.getCanvas().style.cursor = hit ? "pointer" : "";
    });
    map.getCanvas().addEventListener("mouseleave", () => {
      state.hoverPlaceId = null;
      refreshRingHighlight();
    });

    applyFilters();
  });

  // Controls. The slider drags a year window; its value is the window start.
  const yearInput = document.getElementById("year");
  yearInput.min = CONFIG.yearMin;
  yearInput.max = CONFIG.yearMax - CONFIG.windowSizeYears;
  yearInput.value = state.windowStart;
  function paintWindowBand() {
    const span = CONFIG.yearMax - CONFIG.yearMin;
    const startPct = ((state.windowStart - CONFIG.yearMin) / span) * 100;
    const widthPct = (CONFIG.windowSizeYears / span) * 100;
    // The page is RTL, so the track runs right (earliest) to left (latest).
    yearInput.style.background =
      `linear-gradient(to left, #e3d7bd ${startPct}%, #2f5d7a ${startPct}%, ` +
      `#2f5d7a ${startPct + widthPct}%, #e3d7bd ${startPct + widthPct}%)`;
  }
  paintWindowBand();
  let yearSyncTimer = null;
  yearInput.addEventListener("input", () => {
    state.windowStart = +yearInput.value;
    paintWindowBand();
    applyFilters();
    clearTimeout(yearSyncTimer);
    yearSyncTimer = setTimeout(syncUrl, 400);
  });

  // Legend: period-group colors, then the ruling polities of the
  // window start year with the schematic-borders note.
  function renderLegend() {
    const groups = PERIOD_GROUPS.map((group) =>
      `<span class="legend-item"><span class="dot" style="background:${groupColor(group.id)}"></span>${escapeHtml(STRINGS.periodGroups[group.id])}</span>`).join("");
    const era = state.showPolities ? currentPolityEra() : null;
    const polities = era ? `<span class="legend-heading">${escapeHtml(polityLegendLabel(state.windowStart))}</span>`
      + era.polities.map((polity) =>
        `<span class="legend-item"><span class="dot" style="background:${escapeHtml(polity.color)}"></span>${escapeHtml(polity.nameHe)}</span>`).join("")
      + `<span class="legend-note">${escapeHtml(STRINGS.polityLegendNote)}</span>` : "";
    document.getElementById("legend").innerHTML = groups + polities;
  }
  renderLegend();

  const activeToggle = document.getElementById("active-toggle");
  activeToggle.addEventListener("click", () => {
    const list = document.getElementById("active-list");
    const expanded = list.hidden;
    list.hidden = !expanded;
    activeToggle.setAttribute("aria-expanded", String(expanded));
    activeToggle.classList.toggle("open", expanded);
  });

  // Settings section: everything removed from the main panel lives here,
  // starting from CONFIG.defaults.
  const settingsToggle = document.getElementById("settings-toggle");
  settingsToggle.addEventListener("click", () => {
    const section = document.getElementById("settings");
    section.hidden = !section.hidden;
    settingsToggle.setAttribute("aria-expanded", String(!section.hidden));
  });
  document.getElementById("settings-periods").innerHTML = PERIOD_GROUPS.map((group) =>
    `<label><input type="checkbox" value="${escapeHtml(group.id)}"
      ${state.groupIds.has(group.id) ? "checked" : ""} />
      <span class="dot" style="background:${groupColor(group.id)}"></span>${escapeHtml(STRINGS.periodGroups[group.id])}</label>`).join("");
  document.getElementById("settings-periods").addEventListener("change", (e) => {
    e.target.checked ? state.groupIds.add(e.target.value)
                     : state.groupIds.delete(e.target.value);
    applyFilters();
  });
  const transitionsToggle = document.getElementById("toggle-transitions");
  transitionsToggle.checked = CONFIG.defaults.showTransitionArcs;
  transitionsToggle.addEventListener("change", (e) => {
    if (map.getLayer("transitions")) {
      map.setLayoutProperty("transitions", "visibility",
        e.target.checked ? "visible" : "none");
    }
  });
  const politiesToggle = document.getElementById("toggle-polities");
  politiesToggle.checked = CONFIG.defaults.showPolities;
  politiesToggle.addEventListener("change", (e) => {
    state.showPolities = e.target.checked;
    const v = state.showPolities ? "visible" : "none";
    for (const layer of ["polities", "polity-outlines", "polity-markers", "polity-labels"]) {
      if (map.getLayer(layer)) map.setLayoutProperty(layer, "visibility", v);
    }
    renderLegend();
  });
  const placesToggle = document.getElementById("toggle-places");
  placesToggle.checked = CONFIG.defaults.showPlaceLabels;
  placesToggle.addEventListener("change", (e) => {
    const v = e.target.checked ? "visible" : "none";
    for (const layer of ["places", "place-labels-active", "place-labels"]) {
      if (map.getLayer(layer)) map.setLayoutProperty(layer, "visibility", v);
    }
  });
  if (CONFIG.defaults.activeListOpen) activeToggle.click();

  const playBtn = document.getElementById("play");
  playBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? "⏸" : "▶";
    const maxWindowStart = CONFIG.yearMax - CONFIG.windowSizeYears;
    if (state.playing) {
      if (state.windowStart >= maxWindowStart) state.windowStart = CONFIG.yearMin;
      state.timer = setInterval(() => {
        state.windowStart += CONFIG.playStepYears;
        if (state.windowStart >= maxWindowStart) {
          state.windowStart = maxWindowStart;
          playBtn.click();
        }
        yearInput.value = state.windowStart;
        paintWindowBand();
        applyFilters();
      }, CONFIG.playIntervalMs);
    } else {
      clearInterval(state.timer);
    }
  });
}

init();
