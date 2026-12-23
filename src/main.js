// Presentation layer: MapLibre map, panel, timeline, popups, city card.
//
// This file consumes only normalized domain objects from the data layer
// (src/data/). It never fetches or parses raw data files and never
// references raw schema fields. Hebrew text comes from src/ui/strings.js
// and from data values on the domain objects.

import { CONFIG } from "./config.js?v=14";
import { loadDataset, loadCityImage } from "./data/load.js?v=14";
import { illustrationStems } from "./data/parse.js?v=14";
import { PERIOD_GROUPS } from "./data/groups.js?v=14";
import { tenuresInWindow, indexById, searchDataset, citySages, resolveSage, resolvePlaceId, politiesForYear } from "./data/queries.js?v=14";
import { STRINGS, formatYearRange, activeCountLabel, iggeretSourceLabel, polityLegendLabel } from "./ui/strings.js?v=14";
import { escapeHtml } from "./ui/html.js?v=14";
import { activeListHtml } from "./ui/active-list.js?v=14";
import { cityCardHtml } from "./ui/city-card.js?v=14";
import { chooseMapHit } from "./ui/hit-test.js?v=14";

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
function placesSource(places) {
  return {
    type: "FeatureCollection",
    features: places.map((place) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: place.coordinates },
      properties: { placeId: place.id, nameHe: place.nameHe },
    })),
  };
}

function tenuresSource(tenures) {
  return {
    type: "FeatureCollection",
    features: tenures.map((tenure) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: tenure.coordinates },
      properties: {
        tenureId: tenure.id,
        groupId: tenure.groupId,
        startYear: tenure.placementStartYear,
        endYear: tenure.placementEndYear,
        dateConfidence: tenure.dateConfidence,
      },
    })),
  };
}

function politiesSource(era) {
  return {
    type: "FeatureCollection",
    features: (era?.polities || []).map((polity) => ({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [polity.polygon] },
      properties: { polityId: polity.id, color: polity.color },
    })),
  };
}

function polityMarkersSource(era) {
  return {
    type: "FeatureCollection",
    features: (era?.polities || []).map((polity) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: polity.marker },
      properties: { polityId: polity.id, color: polity.color },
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

  // A tenure shows when it overlaps the selected year window.
  function windowFilter() {
    return ["all",
      ["<=", ["get", "startYear"], windowEnd()],
      [">=", ["get", "endYear"], state.windowStart],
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
  function applyFilters() {
    renderActiveList();
    updatePolities();
    if (!map.getLayer("tenures")) return;
    map.setFilter("tenures", ["all", windowFilter(), groupFilter()]);
    // A transition shows when its span overlaps the selected window.
    map.setFilter("transitions", ["all",
      ["<=", ["get", "fromStartYear"], windowEnd()],
      [">=", ["get", "toEndYear"], state.windowStart],
      groupFilter(),
    ]);
  }

  function renderActiveList() {
    if (!state.dataset) return;
    const active = tenuresInWindow(
      state.dataset.tenures, state.windowStart, windowEnd(), state.groupIds);
    document.getElementById("year-label").textContent =
      formatYearRange(state.windowStart, windowEnd());
    document.getElementById("active-label").textContent = activeCountLabel(active.length);
    document.getElementById("active-toggle-label").textContent = activeCountLabel(active.length);
    document.getElementById("active-list").innerHTML = activeListHtml(active, groupColor);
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
      syncUrl();
    });
    syncUrl();
  }

  function sagePopup(tenure) {
    if (state.popup) state.popup.remove();
    const source = tenure.sourceParagraph >= 0 && tenure.sourceParagraphHe
      ? iggeretSourceLabel(tenure.sourceParagraphHe)
      : STRINGS.notFromIggeret;
    state.popup = new maplibregl.Popup({ offset: 10 })
      .setLngLat(tenure.coordinates)
      .setHTML(`<div dir="rtl"><b>${escapeHtml(tenure.nameHe)}</b><br>
        ${escapeHtml(tenure.periodLabelHe)} · ${escapeHtml(tenure.roleHe)}<br>${escapeHtml(tenure.placeLabelHe)}, ${escapeHtml(formatYearRange(tenure.startYear, tenure.endYear))}<br>
        <small>${escapeHtml(tenure.notes || "")}</small><br>
        <small>${escapeHtml(source)}</small>
        ${state.dataset?.cities[tenure.placeId]
          ? `<br><button type="button" class="popup-city">${escapeHtml(STRINGS.openCityCard)}</button>`
          : ""}</div>`)
      .addTo(map);
    state.popup.getElement()?.querySelector(".popup-city")
      ?.addEventListener("click", () => openCityCard(tenure.placeId));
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
    const sageParam = urlParams.get("sage");
    const placeParam = urlParams.get("place");
    if (sageParam && selectSage(sageParam, true)) { /* sage opened */ }
    else if (placeParam && resolvePlaceId(dataset, placeParam)) goToPlace(resolvePlaceId(dataset, placeParam));
    else syncUrl();
  }).catch((error) => console.warn("dataset failed to load", error));

  map.on("load", async () => {
    const dataset = await datasetPromise;
    state.dataset = dataset;
    const tenuresById = indexById(dataset.tenures);
    const placesById = indexById(dataset.places);
    const colorExpression = groupColorExpression();

    map.addSource("places", { type: "geojson", data: placesSource(dataset.places) });
    map.addSource("tenures", { type: "geojson", data: tenuresSource(dataset.tenures) });
    map.addSource("transitions", { type: "geojson", data: transitionsSource(dataset.transitions) });
    const initialEra = politiesForYear(dataset.polities, state.windowStart);
    state.polityEraKey = initialEra
      ? `${initialEra.startYear}-${initialEra.endYear}` : "none";
    map.addSource("polities", { type: "geojson", data: politiesSource(initialEra) });
    map.addSource("polity-markers", { type: "geojson", data: polityMarkersSource(initialEra) });

    // Schematic territories first, under every other layer: soft fill,
    // dashed outline to signal approximate borders.
    const polityVisibility = state.showPolities ? "visible" : "none";
    map.addLayer({
      id: "polities", type: "fill", source: "polities",
      layout: { visibility: polityVisibility },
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
        "line-color": ["get", "color"], "line-width": 1.2,
        "line-opacity": CONFIG.polityOutlineOpacity,
        "line-dasharray": [3, 2],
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
    // Places: fixed point plus label.
    map.addLayer({
      id: "places", type: "circle", source: "places",
      layout: { visibility: CONFIG.defaults.showPlaceLabels ? "visible" : "none" },
      paint: {
        "circle-radius": 3, "circle-color": "#ffffff",
        "circle-stroke-color": "#444444", "circle-stroke-width": 1.2,
      },
    });
    map.addLayer({
      id: "place-labels", type: "symbol", source: "places",
      layout: {
        visibility: CONFIG.defaults.showPlaceLabels ? "visible" : "none",
        "text-field": ["get", "nameHe"], "text-size": 13,
        // Must be a font the basemap glyph server knows (OpenFreeMap:
        // Noto Sans), otherwise labels do not load. MapLibre's default
        // is Open Sans.
        "text-font": ["Noto Sans Regular"],
        "text-offset": [0, 1.1], "text-anchor": "top",
      },
      paint: { "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
    });
    // One marker per polity, below the sage markers so it never
    // covers a sage or a place ring.
    map.addLayer({
      id: "polity-markers", type: "circle", source: "polity-markers",
      layout: { visibility: polityVisibility },
      paint: {
        "circle-radius": CONFIG.polityMarkerRadius,
        "circle-color": ["get", "color"], "circle-opacity": 0.85,
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.6,
      },
    });
    // Sages active in the selected year; size by dating confidence.
    map.addLayer({
      id: "tenures", type: "circle", source: "tenures",
      paint: {
        "circle-radius": ["match", ["get", "dateConfidence"],
          "high", 7, "medium", 6, 5],
        "circle-color": colorExpression,
        "circle-opacity": 0.9,
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.4,
      },
    });

    // Place ring above the sage markers: sages sit exactly on the
    // place point and would otherwise hide the small place marker.
    // The ring stays visible and clickable around the sage.
    map.addLayer({
      id: "place-rings", type: "circle", source: "places",
      layout: { visibility: CONFIG.defaults.showPlaceLabels ? "visible" : "none" },
      paint: {
        "circle-radius": CONFIG.placeRingRadius,
        "circle-color": "#444444", "circle-opacity": 0,
        "circle-stroke-color": "#444444", "circle-stroke-width": 1.6,
        "circle-stroke-opacity": 0.75,
      },
    });

    const openPlace = (place, lngLat) => {
      if (state.dataset.cities[place.id]) { openCityCard(place.id); return; }
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(lngLat)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(place.nameHe)}</b> (${escapeHtml(place.nameEn)})<br>
          ${escapeHtml(place.modernName)}<br><small>${escapeHtml(place.identificationNote)}</small></div>`)
        .addTo(map);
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
    // One click handler for the overlapping markers: center selects
    // the sage, the ring around it (or the label) selects the place.
    // A polity marker is selected only when no sage or place was hit.
    map.on("click", (e) => {
      const r = CONFIG.placeHitRadius;
      const bbox = [[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]];
      const features = map.queryRenderedFeatures(bbox,
        { layers: ["tenures", "place-rings"] });
      const nearest = (layer) => features
        .filter((f) => f.layer.id === layer)
        .map((f) => {
          const p = map.project(f.geometry.coordinates);
          return { feature: f, distance: Math.hypot(p.x - e.point.x, p.y - e.point.y) };
        })
        .sort((a, b) => a.distance - b.distance)[0] || null;
      const sage = nearest("tenures");
      const place = nearest("place-rings");
      const label = map.queryRenderedFeatures(e.point,
        { layers: ["place-labels"] })[0] || null;
      const hit = chooseMapHit({
        sageDistance: sage?.distance ?? null,
        placeDistance: place?.distance ?? null,
        labelHit: Boolean(label),
      }, CONFIG);
      if (hit === "sage" && sage) {
        const tenure = tenuresById.get(sage.feature.properties.tenureId);
        if (tenure) selectSage(tenure.personId);
      } else if (hit === "place") {
        const placeId = label?.properties.placeId
          || place?.feature.properties.placeId;
        const placeObject = placesById.get(placeId);
        if (placeObject) openPlace(placeObject, e.lngLat);
      } else if (state.showPolities && map.getLayer("polity-markers")) {
        const mr = CONFIG.polityMarkerHitRadius;
        const marker = map.queryRenderedFeatures(
          [[e.point.x - mr, e.point.y - mr], [e.point.x + mr, e.point.y + mr]],
          { layers: ["polity-markers"] })[0];
        const polity = currentPolityEra()?.polities
          .find((candidate) => candidate.id === marker?.properties.polityId);
        if (polity) openPolity(polity);
      }
    });
    for (const layer of ["tenures", "places", "place-rings", "place-labels", "polity-markers"]) {
      map.on("mouseenter", layer, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", layer, () => (map.getCanvas().style.cursor = ""));
    }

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
      `linear-gradient(to left, #d8dee6 ${startPct}%, #315f9e ${startPct}%, ` +
      `#315f9e ${startPct + widthPct}%, #d8dee6 ${startPct + widthPct}%)`;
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
    for (const layer of ["polities", "polity-outlines", "polity-markers"]) {
      if (map.getLayer(layer)) map.setLayoutProperty(layer, "visibility", v);
    }
    renderLegend();
  });
  const placesToggle = document.getElementById("toggle-places");
  placesToggle.checked = CONFIG.defaults.showPlaceLabels;
  placesToggle.addEventListener("change", (e) => {
    const v = e.target.checked ? "visible" : "none";
    if (map.getLayer("places")) map.setLayoutProperty("places", "visibility", v);
    if (map.getLayer("place-labels")) map.setLayoutProperty("place-labels", "visibility", v);
    if (map.getLayer("place-rings")) map.setLayoutProperty("place-rings", "visibility", v);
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
