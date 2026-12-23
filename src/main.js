// Presentation layer: MapLibre map, panel, timeline, popups, city card.
//
// This file consumes only normalized domain objects from the data layer
// (src/data/). It never fetches or parses raw data files and never
// references raw schema fields. Hebrew text comes from src/ui/strings.js
// and from data values on the domain objects.

import { CONFIG } from "./config.js?v=7";
import { loadDataset, loadCityImages } from "./data/load.js?v=7";
import { resolveCityImages } from "./data/parse.js?v=7";
import { PERIOD_GROUPS } from "./data/groups.js?v=7";
import { tenuresInWindow, indexById } from "./data/queries.js?v=7";
import { STRINGS, formatYearRange, activeCountLabel, iggeretSourceLabel } from "./ui/strings.js?v=7";
import { escapeHtml } from "./ui/html.js?v=7";
import { activeListHtml } from "./ui/active-list.js?v=7";
import { cityCardHtml } from "./ui/city-card.js?v=7";

const state = {
  windowStart: CONFIG.defaultWindowStart,
  groupIds: new Set(CONFIG.defaults.periodGroups),
  playing: false,
  timer: null,
  dataset: null,
};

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
        startYear: tenure.startYear,
        endYear: tenure.endYear,
        dateConfidence: tenure.dateConfidence,
      },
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
  function applyFilters() {
    renderActiveList();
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
      li.addEventListener("click", () => {
        map.flyTo({ center: [+li.dataset.lon, +li.dataset.lat], zoom: 7 });
        if (li.dataset.place) openCityCard(li.dataset.place);
      });
    });
  }

  let cityImagesPromise = null;
  function ensureCityImages() {
    // Illustrations (~3MB) load only when the first city card opens.
    cityImagesPromise ??= loadCityImages()
      .then((images) => {
        state.dataset.cities = resolveCityImages(state.dataset.cities, images);
      })
      .catch((error) => console.warn("city images failed to load", error));
    return cityImagesPromise;
  }

  async function openCityCard(placeId) {
    if (!state.dataset.cities[placeId]) return;
    await ensureCityImages();
    const city = state.dataset.cities[placeId];
    const el = document.getElementById("city-card");
    if (!city || !el) return;
    el.innerHTML = cityCardHtml(city);
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("city-close").addEventListener("click", () => { el.hidden = true; });
  }

  datasetPromise.then((dataset) => {
    state.dataset = dataset;
    renderActiveList();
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

    map.on("click", "tenures", (e) => {
      const tenure = tenuresById.get(e.features[0].properties.tenureId);
      if (!tenure) return;
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(tenure.nameHe)}</b><br>
          ${escapeHtml(tenure.periodLabelHe)} · ${escapeHtml(tenure.roleHe)}<br>${escapeHtml(tenure.placeLabelHe)}, ${tenure.startYear}–${tenure.endYear}<br>
          <small>${escapeHtml(tenure.notes || "")}</small><br>
          <small>${escapeHtml(iggeretSourceLabel(tenure.sourceParagraph))}</small></div>`)
        .addTo(map);
    });
    const onPlaceClick = (e) => {
      const place = placesById.get(e.features[0].properties.placeId);
      if (!place) return;
      if (state.dataset.cities[place.id]) { openCityCard(place.id); return; }
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(`<div dir="rtl"><b>${escapeHtml(place.nameHe)}</b> (${escapeHtml(place.nameEn)})<br>
          ${escapeHtml(place.modernName)}<br><small>${escapeHtml(place.identificationNote)}</small></div>`)
        .addTo(map);
    };
    map.on("click", "places", onPlaceClick);
    map.on("click", "place-labels", onPlaceClick);
    for (const layer of ["tenures", "places", "place-labels"]) {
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
  yearInput.addEventListener("input", () => {
    state.windowStart = +yearInput.value;
    paintWindowBand();
    applyFilters();
  });

  // Static legend: group colors stay, but there is no period toggle.
  function renderLegend() {
    document.getElementById("legend").innerHTML = PERIOD_GROUPS.map((group) =>
      `<span class="legend-item"><span class="dot" style="background:${groupColor(group.id)}"></span>${escapeHtml(STRINGS.periodGroups[group.id])}</span>`).join("");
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
  const placesToggle = document.getElementById("toggle-places");
  placesToggle.checked = CONFIG.defaults.showPlaceLabels;
  placesToggle.addEventListener("change", (e) => {
    const v = e.target.checked ? "visible" : "none";
    if (map.getLayer("places")) map.setLayoutProperty("places", "visibility", v);
    if (map.getLayer("place-labels")) map.setLayoutProperty("place-labels", "visibility", v);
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
