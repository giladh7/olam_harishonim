// Presentation layer: MapLibre map, panel, timeline, popups, city card.
//
// This file consumes only normalized domain objects from the data layer
// (src/data/). It never fetches or parses raw data files and never
// references raw schema fields. Hebrew text comes from src/ui/strings.js
// and from data values on the domain objects.

import { CONFIG } from "./config.js";
import { loadDataset } from "./data/load.js";
import { activeTenures, indexById } from "./data/queries.js";
import {
  STRINGS, formatYear, activeCountLabel, illustrationAlt, iggeretSourceLabel,
} from "./ui/strings.js";

const state = {
  year: 200,
  periodIds: new Set(),
  playing: false,
  timer: null,
  dataset: null,
};

function periodColor(periodId) {
  return CONFIG.periodColors[periodId] || CONFIG.fallbackPeriodColor;
}

function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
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
        periodId: tenure.periodId,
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
        periodId: transition.periodId,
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

  const datasetPromise = loadDataset({ cityImages: window.CITY_IMAGES || {} });

  function periodColorExpression(periods) {
    return [
      "match", ["get", "periodId"],
      ...periods.flatMap((period) => [period.id, periodColor(period.id)]),
      CONFIG.fallbackPeriodColor,
    ];
  }

  function yearFilter() {
    return ["all",
      ["<=", ["get", "startYear"], state.year],
      [">=", ["get", "endYear"], state.year],
    ];
  }
  function periodFilter() {
    return ["in", ["get", "periodId"], ["literal", [...state.periodIds]]];
  }
  function applyFilters() {
    if (!map.getLayer("tenures")) return;
    map.setFilter("tenures", ["all", yearFilter(), periodFilter()]);
    // A transition shows while the year is inside its window
    // (from the predecessor's start to the successor's end).
    map.setFilter("transitions", ["all",
      ["<=", ["get", "fromStartYear"], state.year],
      [">=", ["get", "toEndYear"], state.year],
      periodFilter(),
    ]);
    renderActiveList();
  }

  function renderActiveList() {
    const active = activeTenures(state.dataset.tenures, state.year, state.periodIds);
    document.getElementById("year-label").textContent = formatYear(state.year);
    document.getElementById("active-label").textContent = activeCountLabel(active.length);
    document.getElementById("active-list").innerHTML = active.map((tenure) =>
      `<li data-lon="${tenure.coordinates[0]}" data-lat="${tenure.coordinates[1]}" data-place="${escapeHtml(tenure.placeId || "")}">
        <span class="dot" style="background:${periodColor(tenure.periodId)}"></span>
        <b>${escapeHtml(tenure.nameHe)}</b> · ${escapeHtml(tenure.roleHe)} · ${escapeHtml(tenure.placeLabelHe)}
        <span class="years">${tenure.startYear}–${tenure.endYear}</span></li>`).join("");
    document.querySelectorAll("#active-list li").forEach((li) => {
      li.addEventListener("click", () => {
        map.flyTo({ center: [+li.dataset.lon, +li.dataset.lat], zoom: 7 });
        if (li.dataset.place) openCityCard(li.dataset.place);
      });
    });
  }

  function openCityCard(placeId) {
    const city = state.dataset.cities[placeId];
    const el = document.getElementById("city-card");
    if (!city || !el) return;
    const confidenceHe = STRINGS.confidence[city.confidence] || "";
    el.innerHTML = `
      <button id="city-close" type="button" aria-label="${escapeHtml(STRINGS.closeCityCard)}">✕</button>
      <h2>${escapeHtml(city.nameHe)}</h2>
      <div class="city-period">${escapeHtml(city.periodLabelHe)}</div>
      ${city.illustrations.map((image) => `<figure><img src="${escapeHtml(image.src)}" alt="${escapeHtml(illustrationAlt(city.nameHe))}" loading="lazy" />
        <figcaption>${escapeHtml(image.captionHe)}</figcaption></figure>`).join("")}
      ${city.illustrations.length === 0 ? `<p class="city-noimg">${escapeHtml(STRINGS.noIllustration)}</p>` : ""}
      <dl>
        <dt>${escapeHtml(STRINGS.jewishPresence)}</dt><dd>${escapeHtml(city.jewishPresenceHe)}</dd>
        <dt>${escapeHtml(STRINGS.torahCenter)}</dt><dd>${escapeHtml(city.torahCenterYearsHe)}</dd>
      </dl>
      <p>${escapeHtml(city.summaryHe)}</p>
      <ul>${city.keyFactsHe.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>
      <p class="city-uncertainty">${escapeHtml(confidenceHe)}${city.uncertaintyNoteHe ? " · " + escapeHtml(city.uncertaintyNoteHe) : ""}</p>
      ${city.sources.length ? `<p class="city-sources">${escapeHtml(STRINGS.sources)}: ${city.sources.map((url, i) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">[${i + 1}]</a>`).join(" ")}</p>` : ""}`;
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("city-close").addEventListener("click", () => { el.hidden = true; });
  }

  map.on("load", async () => {
    const dataset = await datasetPromise;
    state.dataset = dataset;
    state.periodIds = new Set(dataset.periods.map((period) => period.id));
    const tenuresById = indexById(dataset.tenures);
    const placesById = indexById(dataset.places);
    const colorExpression = periodColorExpression(dataset.periods);

    map.addSource("places", { type: "geojson", data: placesSource(dataset.places) });
    map.addSource("tenures", { type: "geojson", data: tenuresSource(dataset.tenures) });
    map.addSource("transitions", { type: "geojson", data: transitionsSource(dataset.transitions) });

    // Transition arcs between centers (below the points).
    map.addLayer({
      id: "transitions", type: "line", source: "transitions",
      paint: {
        "line-color": colorExpression, "line-width": 1.6,
        "line-opacity": 0.55, "line-dasharray": [2, 1.5],
      },
    });
    // Places: fixed point plus label.
    map.addLayer({
      id: "places", type: "circle", source: "places",
      paint: {
        "circle-radius": 3, "circle-color": "#ffffff",
        "circle-stroke-color": "#444444", "circle-stroke-width": 1.2,
      },
    });
    map.addLayer({
      id: "place-labels", type: "symbol", source: "places",
      layout: {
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

    renderPeriodFilters(dataset.periods);
    applyFilters();
  });

  // Controls. Period checkboxes are rendered once the dataset arrives,
  // because period labels are data.
  const yearInput = document.getElementById("year");
  yearInput.addEventListener("input", () => {
    state.year = +yearInput.value;
    applyFilters();
  });

  function renderPeriodFilters(periods) {
    const periodsEl = document.getElementById("periods");
    periodsEl.innerHTML = periods.map((period) =>
      `<label><input type="checkbox" value="${escapeHtml(period.id)}" checked />
        <span class="dot" style="background:${periodColor(period.id)}"></span>${escapeHtml(period.nameHe)}</label>`).join("");
    periodsEl.addEventListener("change", (e) => {
      e.target.checked ? state.periodIds.add(e.target.value)
                       : state.periodIds.delete(e.target.value);
      applyFilters();
    });
  }

  document.getElementById("toggle-transitions").addEventListener("change", (e) =>
    map.setLayoutProperty("transitions", "visibility",
      e.target.checked ? "visible" : "none"));
  document.getElementById("toggle-places").addEventListener("change", (e) => {
    const v = e.target.checked ? "visible" : "none";
    map.setLayoutProperty("places", "visibility", v);
    map.setLayoutProperty("place-labels", "visibility", v);
  });

  const playBtn = document.getElementById("play");
  playBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? "⏸" : "▶";
    if (state.playing) {
      if (state.year >= CONFIG.yearMax) state.year = CONFIG.yearMin;
      state.timer = setInterval(() => {
        state.year += CONFIG.playStepYears;
        if (state.year >= CONFIG.yearMax) {
          state.year = CONFIG.yearMax;
          playBtn.click();
        }
        yearInput.value = state.year;
        applyFilters();
      }, CONFIG.playIntervalMs);
    } else {
      clearInterval(state.timer);
    }
  });
}

init();
