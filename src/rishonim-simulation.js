// Presentation layer: Rishonim simulation page only. Consumes the
// normalized simulation dataset from the data layer; the live map
// and graph are untouched by this page.

import { CONFIG } from "./config.js?v=28";
import { loadRishonimSimulation } from "./data/load.js?v=28";
import { simulationAtYear } from "./data/rishonim.js?v=28";
import { SIM_STRINGS } from "./ui/strings.js?v=28";
import { escapeHtml } from "./ui/html.js?v=28";

const sim = CONFIG.simulation;
const params = new URLSearchParams(location.search);
let year = Number(params.get("year")) || sim.defaultYear;
year = Math.max(sim.yearMin, Math.min(sim.yearMax, year));
let dataset = null;
let selectedCenterId = null;

const el = (id) => document.getElementById(id);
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
  renderCenterCard(snapshot);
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

async function init() {
  try {
    dataset = await loadRishonimSimulation();
  } catch (error) {
    console.warn("simulation data failed to load", error);
    el("counts").textContent = SIM_STRINGS.loadError;
    return;
  }
  await maplibregl.setRTLTextPlugin("vendor/mapbox-gl-rtl-text.js", false);
  map = new maplibregl.Map({
    container: "map",
    style: CONFIG.style,
    center: sim.center,
    zoom: sim.zoom,
    minZoom: CONFIG.minZoom,
    maxZoom: CONFIG.maxZoom,
    renderWorldCopies: CONFIG.renderWorldCopies,
  });
  map.addControl(new maplibregl.NavigationControl(), "bottom-left");
  map.on("load", () => {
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
    render();
  });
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

init();
