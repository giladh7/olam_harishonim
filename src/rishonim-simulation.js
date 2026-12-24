// Presentation layer: Rishonim simulation page only. Consumes the
// normalized simulation dataset from the data layer; the live map
// and graph are untouched by this page.

// Only new or long-stable modules are imported statically. Preview
// hosts can serve a stale cached copy of shared modules (config,
// strings, loader) that lacks the simulation exports; a static named
// import from such a copy fails the whole module and blanks the page.
// Shared config is therefore loaded dynamically with local defaults.
import { loadRishonimSimulationPage } from "./data/rishonim-load.js?v=30";
import { simulationAtYear } from "./data/rishonim.js?v=30";
import { escapeHtml } from "./ui/html.js?v=30";

const FALLBACK_STRINGS = {
  title: "Rishonim simulation",
  heading: "Rishonim simulation",
  banner: "Simulation for review only - unapproved candidate data",
  sub: "Torah centers and core sages, 1038-1492",
  yearLabel: "Year",
  centersLabel: "Active centers",
  sagesLabel: "Core sages",
  linksLabel: "Sample teacher links",
  legendCenter: "Active Torah center in the selected year",
  legendLink: "Sample teacher-student link between centers",
  legendNote: "Marker size grows quietly with the sage count. Years are approximate.",
  mapLink: "Generations map",
  loading: "Loading simulation...",
  loadError: "Simulation data failed to load - refresh or run a local server.",
  centerSages: "Sages at this center in the selected year",
  works: "Works",
  source: "Source",
  fallbackList: "The map did not load, so here are the centers and sages as a list:",
  mapLoading: "The map is loading - meanwhile, here are the centers and sages as a list:",
  mapTimeout: "The map did not load in time, so here are the centers and sages as a list. Try refreshing.",
  mapFallbackStyle: "Map tiles did not load, so a plain map with the centers is shown.",
};
let SIM_STRINGS = FALLBACK_STRINGS;

const sim = {
  yearMin: 1038,
  yearMax: 1492,
  defaultYear: 1150,
  sampleYears: [1050, 1150, 1250, 1350, 1450],
  center: [18, 38],
  zoom: 3.4,
  markerColor: "#8a4a2b",
  markerStroke: "#fff8ea",
  linkColor: "#2f5d7a",
};
const mapDefaults = {
  style: "https://tiles.openfreemap.org/styles/positron",
  minZoom: 0,
  maxZoom: 22,
  renderWorldCopies: true,
  basemapColors: { land: "#f2e8d5", water: "#a8c8d8" },
  placeLabelColor: "#211a12",
  placeLabelHalo: "rgba(255,250,235,0.95)",
};
let CONFIG = mapDefaults;
const params = new URLSearchParams(location.search);
let year = Number(params.get("year")) || sim.defaultYear;
year = Math.max(sim.yearMin, Math.min(sim.yearMax, year));
let dataset = null;
let selectedCenterId = null;
// The list stays visible until a map has actually loaded its style
// and layers (mapReady), not merely until a Map object exists: a
// hung style or tile host otherwise leaves a white map and hides
// the fallback at the same time.
let mapReady = false;
let mapStatus = "loading";
const CONFIG_TIMEOUT_MS = 2500;
const RTL_TIMEOUT_MS = 4000;
const MAP_LOAD_TIMEOUT_MS = 9000;

function withTimeout(promise, timeoutMs, label) {
  let timer = null;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout: ${label}`)), timeoutMs);
  });
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer));
}

const el = (id) => document.getElementById(id);
function fillText() {
document.title = SIM_STRINGS.title;
el("banner").textContent = SIM_STRINGS.banner;
el("heading").textContent = SIM_STRINGS.heading;
el("sub").textContent = SIM_STRINGS.sub;
el("year-label").textContent = SIM_STRINGS.yearLabel;
el("map-link").textContent = SIM_STRINGS.mapLink;
el("counts").textContent = SIM_STRINGS.loading;
el("legend").innerHTML =
  `<div><span class="dot"></span>${escapeHtml(SIM_STRINGS.legendCenter)}</div>` +
  `<div><span class="line"></span>${escapeHtml(SIM_STRINGS.legendLink)}</div>` +
  `<div>${escapeHtml(SIM_STRINGS.legendNote)}</div>`;
}
fillText();

const slider = el("year");
slider.min = sim.yearMin;
slider.max = sim.yearMax;
slider.value = year;
slider.setAttribute("aria-label", SIM_STRINGS.yearLabel);

const sampleWrap = el("sample-years");
for (const sampleYear of sim.sampleYears) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = sampleYear;
  button.dataset.year = sampleYear;
  button.addEventListener("click", () => setYear(sampleYear));
  sampleWrap.appendChild(button);
}

function centerFeatures(snapshot) {
  return dataset.centers
    .filter((center) => snapshot.byCenter.has(center.id))
    .map((center) => ({
      type: "Feature",
      geometry: { type: "Point", coordinates: [center.lon, center.lat] },
      properties: {
        id: center.id,
        name: center.name,
        weight: snapshot.byCenter.get(center.id).length,
      },
    }));
}

function linkFeatures(snapshot) {
  const sageById = new Map(dataset.sages.map((sage) => [sage.id, sage]));
  const centerById = new Map(dataset.centers.map((center) => [center.id, center]));
  return snapshot.links.map((link) => {
    const from = centerById.get(sageById.get(link.fromId).centerId);
    const to = centerById.get(sageById.get(link.toId).centerId);
    const midLon = (from.lon + to.lon) / 2;
    const midLat = (from.lat + to.lat) / 2 + Math.abs(to.lon - from.lon) * 0.08;
    return {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [[from.lon, from.lat], [midLon, midLat], [to.lon, to.lat]],
      },
      properties: {},
    };
  });
}

let map = null;
let mapGeneration = 0;

function render() {
  if (!dataset) return;
  const snapshot = simulationAtYear(dataset, year);
  el("year-value").textContent = year;
  slider.value = year;
  for (const button of sampleWrap.children) {
    button.classList.toggle("active", Number(button.dataset.year) === year);
  }
  el("counts").textContent =
    `${SIM_STRINGS.centersLabel}: ${snapshot.byCenter.size} · ` +
    `${SIM_STRINGS.sagesLabel}: ${snapshot.active.length} · ` +
    `${SIM_STRINGS.linksLabel}: ${snapshot.links.length}`;
  history.replaceState(null, "", `?year=${year}`);
  if (map && map.getSource("sim-centers")) {
    map.getSource("sim-centers").setData({
      type: "FeatureCollection", features: centerFeatures(snapshot),
    });
    map.getSource("sim-links").setData({
      type: "FeatureCollection", features: linkFeatures(snapshot),
    });
  }
  const status = el("map-status");
  if (mapStatus === "fallback-style") {
    status.textContent = SIM_STRINGS.mapFallbackStyle;
    status.hidden = false;
  } else if (mapStatus === "timeout" || mapStatus === "error") {
    status.textContent = mapStatus === "timeout"
      ? SIM_STRINGS.mapTimeout : SIM_STRINGS.fallbackList;
    status.hidden = false;
  } else {
    status.hidden = true;
    status.textContent = "";
  }
  renderCenterCard(snapshot);
  renderFallbackList(snapshot);
}

function renderFallbackList(snapshot) {
  const box = el("fallback-list");
  if (mapReady) { box.hidden = true; box.innerHTML = ""; return; }
  const statusText = mapStatus === "timeout"
    ? SIM_STRINGS.mapTimeout
    : mapStatus === "fallback-style"
      ? SIM_STRINGS.mapFallbackStyle
      : mapStatus === "error"
        ? SIM_STRINGS.fallbackList
        : SIM_STRINGS.mapLoading;
  const rows = [...snapshot.byCenter.entries()]
    .map(([centerId, sages]) => ({
      center: dataset.centers.find((item) => item.id === centerId),
      sages,
    }))
    .filter((row) => row.center)
    .sort((a, b) => a.center.name.localeCompare(b.center.name))
    .map((row) => `<li><strong>${escapeHtml(row.center.name)}</strong>: ` +
      row.sages.map((sage) => escapeHtml(sage.name)).join(", ") + `</li>`)
    .join("");
  box.innerHTML = `<p class="meta">${escapeHtml(statusText)}</p><ul>${rows}</ul>`;
  box.hidden = false;
}

function renderCenterCard(snapshot) {
  const card = el("center-card");
  const center = dataset.centers.find((item) => item.id === selectedCenterId);
  const sages = center ? snapshot.byCenter.get(center.id) : null;
  if (!center || !sages) { card.hidden = true; card.innerHTML = ""; return; }
  const items = [...sages]
    .sort((a, b) => a.start - b.start)
    .map((sage) => {
      const works = sage.works
        ? `<div class="meta">${escapeHtml(SIM_STRINGS.works)}: ${escapeHtml(sage.works)}</div>` : "";
      return `<li><strong>${escapeHtml(sage.name)}</strong> ` +
        `<span class="meta">${sage.start}–${sage.end}</span>${works}` +
        `<div class="meta">${escapeHtml(SIM_STRINGS.source)}: ${escapeHtml(sage.source)}</div></li>`;
    })
    .join("");
  card.innerHTML =
    `<h2>${escapeHtml(center.name)}</h2>` +
    `<div class="meta">${escapeHtml(SIM_STRINGS.centerSages)} · ${year}</div>` +
    `<ul>${items}</ul>`;
  card.hidden = false;
}

function setYear(nextYear) {
  year = Math.max(sim.yearMin, Math.min(sim.yearMax, nextYear));
  render();
}
slider.addEventListener("input", () => setYear(Number(slider.value)));

function addSimulationLayers() {
  // Warm atlas recolor, guarded like the live map: a changed
  // external style falls back to the plain basemap.
  try {
    const colors = CONFIG.basemapColors;
    for (const layer of map.getStyle().layers) {
      if (layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", colors.land);
      } else if (layer.id.includes("water") && layer.type === "fill") {
        map.setPaintProperty(layer.id, "fill-color", colors.water);
      }
    }
  } catch (error) {
    console.warn("basemap recolor skipped", error);
  }
  if (!map.getSource("sim-links")) {
    map.addSource("sim-links", {
      type: "geojson", data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: "sim-links", type: "line", source: "sim-links",
      paint: {
        "line-color": sim.linkColor, "line-width": 1.4,
        "line-opacity": 0.55, "line-dasharray": [2, 2],
      },
    });
  }
  if (!map.getSource("sim-centers")) {
    map.addSource("sim-centers", {
      type: "geojson", data: { type: "FeatureCollection", features: [] },
    });
    map.addLayer({
      id: "sim-centers", type: "circle", source: "sim-centers",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "weight"],
          1, 4.5, 4, 6, 9, 8],
        "circle-color": sim.markerColor,
        "circle-stroke-color": sim.markerStroke,
        "circle-stroke-width": 1.6,
      },
    });
    map.addLayer({
      id: "sim-labels", type: "symbol", source: "sim-centers",
      layout: {
        "text-field": ["get", "name"],
        "text-font": ["Noto Sans Regular"],
        "text-size": 12,
        "text-offset": [0, 1.1],
        "text-anchor": "top",
      },
      paint: {
        "text-color": CONFIG.placeLabelColor,
        "text-halo-color": CONFIG.placeLabelHalo,
        "text-halo-width": 1.4,
      },
    });
  }
}

// A plain inline style with no external tiles: if the basemap host
// hangs or fails, the centers and links still render on a warm
// ground instead of a white page. Glyphs still come from the tile
// host; without them the circles and links remain visible.
function plainStyle() {
  return {
    version: 8,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {},
    layers: [{
      id: "background", type: "background",
      paint: { "background-color": CONFIG.basemapColors.land },
    }],
  };
}

function createMap(style, generation) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const candidate = new maplibregl.Map({
      container: "map",
      style,
      center: sim.center,
      zoom: sim.zoom,
      minZoom: CONFIG.minZoom,
      maxZoom: CONFIG.maxZoom,
      renderWorldCopies: CONFIG.renderWorldCopies,
    });
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try { candidate.remove(); } catch (error) { /* already gone */ }
      reject(new Error("timeout: map load"));
    }, MAP_LOAD_TIMEOUT_MS);
    candidate.on("load", () => {
      if (settled || generation !== mapGeneration) return;
      settled = true;
      clearTimeout(timer);
      resolve(candidate);
    });
    candidate.on("error", (event) => {
      // Tile errors after load are not fatal; a style error before
      // load is, and triggers the plain-style fallback.
      if (settled || generation !== mapGeneration) return;
      const message = String(event?.error?.message ?? "");
      if (/style|sprite|glyph/i.test(message)) {
        settled = true;
        clearTimeout(timer);
        try { candidate.remove(); } catch (error) { /* already gone */ }
        reject(event.error ?? new Error(message));
      }
    });
  });
}

async function initMap() {
  if (!window.maplibregl) throw new Error("map library unavailable");
  // The RTL plugin only shapes Hebrew labels; a hung plugin must
  // never block the map or the list.
  try {
    await withTimeout(
      maplibregl.setRTLTextPlugin("vendor/mapbox-gl-rtl-text.js", false),
      RTL_TIMEOUT_MS, "rtl plugin");
  } catch (error) {
    console.warn("rtl plugin unavailable, continuing", error);
  }
  const generation = ++mapGeneration;
  try {
    map = await createMap(CONFIG.style, generation);
  } catch (error) {
    console.warn("basemap style failed, using plain style", error);
    mapStatus = "fallback-style";
    render();
    map = await createMap(plainStyle(), generation);
  }
  map.addControl(new maplibregl.NavigationControl(), "bottom-left");
  addSimulationLayers();
  mapReady = true;
  if (mapStatus === "loading") mapStatus = "ready";
  map.on("click", "sim-centers", (event) => {
    selectedCenterId = event.features[0].properties.id;
    render();
  });
  map.on("mouseenter", "sim-centers", () => {
    map.getCanvas().style.cursor = "pointer";
  });
  map.on("mouseleave", "sim-centers", () => {
    map.getCanvas().style.cursor = "";
  });
  render();
}

async function init() {
  try {
    const loaded = await loadRishonimSimulationPage();
    dataset = loaded.dataset;
    if (loaded.strings) { SIM_STRINGS = { ...FALLBACK_STRINGS, ...loaded.strings }; fillText(); }
  } catch (error) {
    console.warn("simulation data failed to load", error);
    el("counts").textContent = SIM_STRINGS.loadError;
    return;
  }
  // Show counts and the center list immediately. Nothing external
  // (shared config, RTL plugin, basemap tiles) may gate the first
  // render: that gating is what left the page on its loading text
  // with a white map when a preview host served a slow module.
  render();
  // Shared config is an enhancement with a deadline; stale, missing
  // or hung copies fall back to the local defaults above.
  try {
    const shared = await withTimeout(
      import("./config.js?v=30"), CONFIG_TIMEOUT_MS, "shared config");
    if (shared.CONFIG) CONFIG = { ...mapDefaults, ...shared.CONFIG };
    if (shared.CONFIG?.simulation) Object.assign(sim, shared.CONFIG.simulation);
  } catch (error) {
    console.warn("shared config unavailable, using defaults", error);
  }
  try {
    await initMap();
  } catch (error) {
    // No WebGL, no map library, or every style timed out: keep the
    // panel, counts, slider and the list instead of a white page.
    console.warn("map unavailable, showing list fallback", error);
    map = null;
    mapReady = false;
    mapStatus = /timeout/.test(String(error?.message ?? "")) ? "timeout" : "error";
    render();
  }
}

init();
