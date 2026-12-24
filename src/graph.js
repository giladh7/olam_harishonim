// Generations graph page: by default a clean layered DAG with one period
// open, generation-band rows x yeshiva columns, and large labeled pills.
// Edge styles: explicit teacher = solid with arrow, derived from list
// order = dashed with arrow, not clarified = dash-dot with arrow,
// next-in-list = dotted without arrow and off by default, transmission
// (shmuot) = long-dashed teal with arrow and off by default, colleague
// (chavruta) = purple without arrow and off by default, rival = red dashed. Legacy layouts live behind the advanced
// options toggle. Hand-rolled SVG, no external libraries.
//
// Presentation layer only (AGENTS.md rules 1-2): Hebrew UI text comes from
// src/ui/strings.js, and data arrives as normalized domain objects from
// the data layer (loadGraph). No fetching or raw schema fields here.

import { STRINGS, formatGraphYear, gematriaLabel } from "./ui/strings.js?v=28";
import { loadGraph } from "./data/load.js?v=28";
import { CONFIG } from "./config.js?v=28";

const G = STRINGS.graph;

// graph.html carries no Hebrew; every static label is filled from strings.
function applyStaticStrings() {
  const setText = (id, text) => { document.getElementById(id).textContent = text; };
  document.title = G.title;
  setText("graph-heading", G.heading);
  setText("graph-subtitle", G.subtitle);
  setText("map-link", G.mapLink);
  const search = document.getElementById("search");
  search.placeholder = G.searchPlaceholder;
  search.setAttribute("aria-label", G.searchLabel);
  setText("advanced-toggle", G.advancedToggle);
  document.getElementById("period-chips").setAttribute("aria-label", G.periodChipsLabel);
  setText("layout-heading", G.layoutHeading);
  setText("layout-dag-label", G.layoutDag);
  setText("layout-generations-label", G.layoutGenerations);
  setText("layout-spaced-label", G.layoutSpaced);
  setText("layout-global-label", G.layoutGlobal);
  setText("edges-heading", G.edgesHeading);
  setText("legend-explicit", G.legendExplicit);
  setText("legend-derived", G.legendDerived);
  setText("legend-undecided", G.legendUndecided);
  setText("legend-successor", G.legendSuccessor);
  setText("legend-transmission", G.legendTransmission);
  setText("legend-colleague", G.legendColleague);
  setText("legend-rival", G.legendRival);
  setText("toggle-labels-label", G.toggleLabels);
  setText("periods-heading", G.periodsHeading);
  setText("until-year-heading", G.untilYearHeading);
  setText("year-tick-min", formatGraphYear(-60));
  setText("note-strong", G.noteStrong);
  setText("note-body", G.noteBody);
  setText("note-controls", G.noteControls);
  document.getElementById("graph").setAttribute("aria-label", G.graphLabel);
  document.getElementById("zoom-controls").setAttribute("aria-label", G.zoomLabel);
  const zoomIn = document.getElementById("zoom-in");
  zoomIn.setAttribute("aria-label", G.zoomIn);
  zoomIn.title = G.zoomInTitle;
  const zoomOut = document.getElementById("zoom-out");
  zoomOut.setAttribute("aria-label", G.zoomOut);
  zoomOut.title = G.zoomOutTitle;
  const zoomFit = document.getElementById("zoom-fit");
  zoomFit.textContent = G.zoomFit;
  zoomFit.setAttribute("aria-label", G.zoomFitLabel);
  zoomFit.title = G.zoomFitTitle;
}
applyStaticStrings();

const W = 2400, TOP = 70, LEFT = 130, RIGHT = 40;
let laneGeom = []; // {y, h} per period in the legacy layouts
let dagGeom = { w: 1200, h: 1400, bands: [] }; // DAG geometry: bands and columns
const YEAR_MIN = -80, YEAR_MAX = 1060;
const xFor = y => LEFT + (y - YEAR_MIN) / (YEAR_MAX - YEAR_MIN) * (W - LEFT - RIGHT);

const svg = document.getElementById("graph");
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
// Soft fill tint derived from the period color (mixed toward a light background).
function tint(hex, f = 0.82) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const mix = v => Math.round(v + (250 - v) * f);
  return `rgb(${c.map(mix).join(",")})`;
}

let nodes = [], edges = [], byId = new Map(), periods = [];
let selected = null;
let placeFilter = null; // placeId from the deep link: highlights that city's sages
const urlParams = new URLSearchParams(location.search);
const state = {
  layout: CONFIG.graph.layout, scope: null, // scope: a periodId or "all"
  successor: CONFIG.graph.showSuccessorEdges,
  transmission: CONFIG.graph.showTransmissionEdges,
  colleague: CONFIG.graph.showColleagueEdges,
  labels: CONFIG.graph.showLabels,
  year: Math.max(CONFIG.yearMin, Math.min(CONFIG.graph.yearMax,
    parseInt(urlParams.get("year"), 10) || CONFIG.graph.yearMax)),
  periods: new Set(),
};

loadGraph().then(data => {
  nodes = data.nodes; edges = data.edges; periods = data.periods;
  byId = new Map(nodes.map(n => [n.id, n]));
  periods.forEach(p => state.periods.add(p.id));
  state.scope = periods[0].id; // uncluttered opening: one period open
  buildControls(); layout(); draw(); fitView();
  // Deep link: ?sage=&place=&year=, same shape as on the map page.
  const sageParam = urlParams.get("sage"), placeParam = urlParams.get("place");
  const placeId = placeParam && nodes.some(n => n.placeId === placeParam) ? placeParam
    : placeParam && nodes.some(n => n.placeId === `place_${placeParam}`) ? `place_${placeParam}` : null;
  if (placeId) placeFilter = placeId;
  // Deep link by readable slug; legacy person_XX_YYY ids still resolve.
  const sageNode = sageParam ? nodes.find(n => n.slug === sageParam || n.id === sageParam) : null;
  if (sageNode) {
    if (state.year < sageNode.placementStartYear) { state.year = sageNode.placementStartYear; syncYearInput(); }
    select(sageNode.id, true);
  } else if (placeFilter) {
    state.scope = "all";
    document.querySelectorAll("#period-chips .chip").forEach(c =>
      c.classList.toggle("active", c.dataset.scope === "all"));
    layout(); draw(); fitView(); syncUrl();
  } else syncUrl();
}).catch(err => {
  const card = document.getElementById("card");
  card.hidden = false;
  card.textContent = G.loadError;
  console.error(err);
});

function layout() {
  if (state.layout === "dag") layoutDag();
  else if (state.layout === "generations") layoutGenerations();
  else layoutLanes(state.layout === "spaced");
}

/* ================= Layered DAG =================
   Rows are generation bands, columns are yeshivas, so parallel yeshivas
   sit side by side. In the "all" scope every sage shares the same
   generation-band rows. Layout never changes any date. */
const PILL_H = 46, LAYER_H = 112, GAP_X = 24, BAND_HEAD = 64;
const pillW = n => Math.max(96, Math.min(248, 38 + n.nameHe.length * 10.2));

const YESHIVA_ORDER = G.yeshivaOrder;
function layoutDag() {
  const shown = state.scope === "all" ? nodes : nodes.filter(n => n.periodId === state.scope);
  const colsPresent = [...new Set(shown.map(n => n.yeshivaHe || n.placeHe))].sort((a, b) => {
    const ia = YESHIVA_ORDER.indexOf(a), ib = YESHIVA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "he");
  });
  // A crowded cell spills into sub-columns inside its yeshiva column,
  // up to 6 sages per sub-column, so a generation row stays short.
  const MAX_STACK = 6;
  const cellCount = new Map();
  shown.forEach(n => {
    const k = n.generationBand + "|" + (n.yeshivaHe || n.placeHe);
    cellCount.set(k, (cellCount.get(k) || 0) + 1);
  });
  const subCols = new Map(colsPresent.map(c => [c, Math.max(1,
    ...[...cellCount.entries()].filter(([k]) => k.endsWith("|" + c))
      .map(([, v]) => Math.ceil(v / MAX_STACK)))]));
  const colW = new Map(colsPresent.map(c => [c,
    subCols.get(c) * Math.max(176, ...shown.filter(n => (n.yeshivaHe || n.placeHe) === c).map(n => pillW(n) + 36))]));
  const MARGIN = 150, HEAD = 96;
  const canvasW = MARGIN + colsPresent.reduce((sum, c) => sum + colW.get(c), 0) + 40;
  // Columns run right to left (Hebrew reading order).
  const columns = []; let xRight = canvasW - 40;
  colsPresent.forEach(c => {
    const w = colW.get(c);
    columns.push({ nameHe: c, x: xRight - w / 2, width: w, xRight, sub: subCols.get(c) });
    xRight -= w;
  });
  const colOf = new Map(columns.map(c => [c.nameHe, c]));
  const bandNums = [...new Set(shown.map(n => n.generationBand))].sort((a, b) => a - b);
  const bands = []; let y = HEAD;
  bandNums.forEach(band => {
    const inBand = shown.filter(n => n.generationBand === band);
    const cells = new Map();
    inBand.forEach(n => {
      const c = n.yeshivaHe || n.placeHe;
      if (!cells.has(c)) cells.set(c, []);
      cells.get(c).push(n);
    });
    cells.forEach(cell => cell.sort((a, b) =>
      a.periodOrder - b.periodOrder || a.generationOrder - b.generationOrder));
    const maxStack = Math.max(1, ...[...cells.values()].map(c => Math.min(MAX_STACK, c.length)));
    const height = maxStack * (PILL_H + 18) + 30;
    cells.forEach((cell, c) => cell.forEach((n, i) => {
      const col = colOf.get(c), subW = col.width / col.sub;
      n.w = pillW(n);
      n.x = col.xRight - (Math.floor(i / MAX_STACK) + 0.5) * subW;
      n.y = y + 24 + (i % MAX_STACK) * (PILL_H + 18) + PILL_H / 2;
    }));
    const y0 = band * 30 - 60;
    bands.push({ band, y, height, label: `${formatGraphYear(y0)}–${y0 + 29}` });
    y += height;
  });
  dagGeom = { w: canvasW, h: y + 30, bands, columns };
}

// Generations order (legacy): periods stacked top to bottom; inside each
// period, rows follow list order (generationOrder), up to 8 sages per row.
function layoutGenerations() {
  laneGeom = [];
  const PER_ROW = 8, ROW_H = 118, HEADER = 52, GAP = 240;
  const X_MIN = 190, X_MAX = W - 190;
  const teacherOf = new Map(), prevOf = new Map();
  edges.forEach(e => {
    if (e.type === "successor") prevOf.set(e.toId, e.fromId);
    else if (e.type === "colleague_pair") { /* colleague pair: neither teacher nor predecessor */ }
    else {
      if (!teacherOf.has(e.toId)) teacherOf.set(e.toId, []);
      teacherOf.get(e.toId).push(e.fromId);
    }
  });
  const placed = new Map();
  let yCursor = 30;
  periods.forEach((p, li) => {
    const lane = nodes.filter(n => n.periodId === p.id)
      .sort((a, b) => a.generationOrder - b.generationOrder);
    p.yearMin = Math.min(...lane.map(n => n.placementStartYear));
    p.yearMax = Math.max(...lane.map(n => n.placementEndYear));
    const rows = [];
    for (let i = 0; i < lane.length; i += PER_ROW) rows.push(lane.slice(i, i + PER_ROW));
    const h = HEADER + rows.length * ROW_H + 18;
    laneGeom[li] = { y: yCursor, h };
    rows.forEach((row, ri) => {
      const y = yCursor + HEADER + ri * ROW_H + ROW_H / 2;
      row.forEach(n => {
        n.r = 6 + Math.min(8, n.degree * 1.1);
        n.y = y;
        const anchors = (teacherOf.get(n.id) || []).filter(id => placed.has(id));
        if (anchors.length) n.wantX = anchors.reduce((s, id) => s + placed.get(id), 0) / anchors.length;
        else if (prevOf.has(n.id) && placed.has(prevOf.get(n.id))) n.wantX = placed.get(prevOf.get(n.id));
        else n.wantX = null;
      });
      const anchored = row.filter(n => n.wantX !== null);
      const free = row.filter(n => n.wantX === null)
        .sort((a, b) => a.placeHe.localeCompare(b.placeHe, "he") || a.generationOrder - b.generationOrder);
      if (!anchored.length) {
        const total = (row.length - 1) * GAP;
        free.forEach((n, i) => { n.wantX = W / 2 - total / 2 + i * GAP; });
      } else {
        free.forEach(n => { n.wantX = W / 2 + (n.generationOrder % 5 - 2) * GAP; });
      }
      const sorted = row.slice().sort((a, b) => a.wantX - b.wantX || a.generationOrder - b.generationOrder);
      sorted.forEach((n, i) => {
        n.x = Math.max(X_MIN, Math.min(X_MAX, n.wantX));
        if (i > 0) n.x = Math.max(n.x, sorted[i - 1].x + GAP);
      });
      sorted[sorted.length - 1].x = Math.min(sorted[sorted.length - 1].x, X_MAX);
      for (let i = sorted.length - 2; i >= 0; i--)
        sorted[i].x = Math.min(sorted[i].x, sorted[i + 1].x - GAP);
      row.forEach((n, i) => { n.y += (i - (row.length - 1) / 2) * 10; });
      sorted.forEach(n => placed.set(n.id, n.x));
    });
    yCursor += h;
  });
  nodes.forEach(n => { n.x = W - n.x; });
}

// Timeline layouts (legacy): x by mid-activity year; sub-rows inside each period lane.
function layoutLanes(spaced) {
  laneGeom = [];
  const lanes = new Map(periods.map(p => [p.id, []]));
  nodes.forEach(n => lanes.get(n.periodId).push(n));
  periods.forEach((p, li) => {
    const lane = lanes.get(p.id).sort((a, b) => a.midYear - b.midYear || a.generationOrder - b.generationOrder);
    p.yearMin = Math.min(...lane.map(n => n.placementStartYear));
    p.yearMax = Math.max(...lane.map(n => n.placementEndYear));
    const rowsEndX = [];
    lane.forEach((n, i) => {
      if (spaced) {
        const t = p.yearMax > p.yearMin
          ? (((n.placementStartYear + n.placementEndYear) / 2) - p.yearMin) / (p.yearMax - p.yearMin) : 0.5;
        const rank = lane.length > 1 ? i / (lane.length - 1) : 0.5;
        n.x = LEFT + (0.35 * t + 0.65 * rank) * (W - LEFT - RIGHT);
      } else {
        n.x = xFor(((n.placementStartYear + n.placementEndYear) / 2));
      }
      n.r = 5 + Math.min(9, n.degree * 1.1);
      let row = rowsEndX.findIndex(end => n.x - end > 34);
      if (row === -1) { row = rowsEndX.length; rowsEndX.push(-1e9); }
      rowsEndX[row] = n.x;
      n.row = row; n.rows = 0;
    });
    const rows = Math.max(1, rowsEndX.length);
    const h = Math.max(170, rows * 30 + 56);
    const y0 = li === 0 ? TOP : laneGeom[li - 1].y + laneGeom[li - 1].h;
    laneGeom[li] = { y: y0, h };
    lane.forEach(n => {
      n.y = y0 + (rows === 1 ? h / 2 : 40 + n.row * (h - 70) / (rows - 1));
    });
  });
}

/* ================= Deep link and context ================= */
function syncUrl() {
  const q = new URLSearchParams();
  if (selected) q.set("sage", byId.get(selected)?.slug || selected);
  const place = selected ? byId.get(selected)?.placeId : placeFilter;
  if (place) q.set("place", place);
  q.set("year", state.year);
  history.replaceState(null, "", "?" + q.toString());
}
function syncYearInput() {
  const year = document.getElementById("year");
  if (year) year.value = state.year;
  const label = document.getElementById("year-label");
  if (label) label.textContent = formatGraphYear(state.year);
}

/* ================= Controls ================= */
function buildControls() {
  // Custom result list (not a datalist, which is unreliable for phone
  // touch): typing shows up to 8 results under the box; tap/click selects.
  const normName = t => String(t || "").replace(/[\u05F3\u05F4"'`]/g, "").replace(/\s+/g, " ").trim();
  const escSearch = t => String(t ?? "").replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const searchInput = document.getElementById("search");
  const searchBox = document.getElementById("search-results");
  const searchItems = nodes.slice()
    .sort((a, b) => a.nameHe.localeCompare(b.nameHe, "he"))
    .map(n => ({ nameHe: n.nameHe, sub: `${n.placeHe}, ${n.startYear == null && n.endYear == null ? formatGraphYear(null) : `${formatGraphYear(n.startYear)}–${formatGraphYear(n.endYear)}`}`, id: n.id }));
  const searchMatches = q => searchItems
    .map(it => {
      const n = normName(it.nameHe);
      const rank = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : -1;
      return { it, rank };
    })
    .filter(x => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.it.nameHe.localeCompare(b.it.nameHe, "he"))
    .slice(0, 8)
    .map(x => x.it);
  const hideSearch = () => { searchBox.hidden = true; searchBox.innerHTML = ""; };
  const chooseSearch = it => {
    searchInput.value = it.nameHe; hideSearch(); searchInput.blur(); select(it.id, true);
  };
  const renderSearch = () => {
    const q = normName(searchInput.value);
    if (!q) { hideSearch(); return; }
    const found = searchMatches(q);
    if (!found.length) { hideSearch(); return; }
    searchBox.innerHTML = "";
    found.forEach(it => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "search-result";
      b.setAttribute("role", "option");
      b.innerHTML = `<b>${escSearch(it.nameHe)}</b> <span class="search-sub">${escSearch(it.sub)}</span>`;
      b.addEventListener("pointerdown", e => { e.preventDefault(); chooseSearch(it); });
      searchBox.appendChild(b);
    });
    searchBox.hidden = false;
  };
  searchInput.addEventListener("input", renderSearch);
  searchInput.addEventListener("focus", renderSearch);
  searchInput.addEventListener("keydown", e => {
    if (e.key === "Enter") {
      const found = searchMatches(normName(searchInput.value));
      if (found.length) { e.preventDefault(); chooseSearch(found[0]); }
    } else if (e.key === "Escape") hideSearch();
  });
  document.addEventListener("pointerdown", e => {
    if (!searchBox.hidden && !e.target.closest(".search-wrap")) hideSearch();
  });
  // Period chips: the only choice in the main interface.
  const chips = document.getElementById("period-chips");
  const mkChip = (value, label, color) => {
    const b = document.createElement("button");
    b.className = "chip" + (state.scope === value ? " active" : "");
    b.dataset.scope = value;
    b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : "") + label;
    b.addEventListener("click", () => {
      state.scope = value;
      if (state.layout !== "dag") { // choosing a period returns to the clean DAG
        state.layout = "dag";
        document.querySelector('input[name="layout"][value="dag"]').checked = true;
      }
      chips.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.dataset.scope === value));
      layout(); draw(); fitView(); syncUrl();
    });
    chips.appendChild(b);
  };
  periods.forEach(p => mkChip(p.id, p.nameHe, p.color));
  mkChip("all", G.allPeriods, null);

  const adv = document.getElementById("advanced");
  const toggle = document.getElementById("advanced-toggle");
  toggle.addEventListener("click", () => {
    adv.hidden = !adv.hidden;
    toggle.setAttribute("aria-expanded", String(!adv.hidden));
  });
  const box = document.getElementById("periods");
  periods.forEach(p => {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" checked /> <span class="period-dot" style="background:${p.color}"></span>${p.nameHe}`;
    label.querySelector("input").addEventListener("change", e => {
      e.target.checked ? state.periods.add(p.id) : state.periods.delete(p.id);
      draw();
    });
    box.appendChild(label);
  });
  const bind = (id, key) => document.getElementById(id).addEventListener("change", e => { state[key] = e.target.checked; draw(); });
  bind("toggle-successor", "successor"); bind("toggle-transmission", "transmission");
  bind("toggle-colleague", "colleague"); bind("toggle-labels", "labels");
  document.querySelectorAll('input[name="layout"]').forEach(r =>
    r.addEventListener("change", e => {
      if (!e.target.checked) return;
      state.layout = e.target.value; layout(); draw(); fitView();
    }));
  const year = document.getElementById("year");
  syncYearInput();
  year.addEventListener("input", () => {
    state.year = +year.value;
    document.getElementById("year-label").textContent = formatGraphYear(state.year);
    draw(); syncUrl();
  });
}

const visibleNode = n => n.placementStartYear <= state.year && (state.layout === "dag"
  ? (state.scope === "all" || n.periodId === state.scope)
  : state.periods.has(n.periodId));
const visibleEdge = e => (e.type !== "successor" || state.successor)
  && (e.type !== "transmission" || state.transmission)
  && (e.type !== "colleague_pair" || state.colleague)
  && visibleNode(byId.get(e.fromId)) && visibleNode(byId.get(e.toId));

function neighbors(id) {
  const set = new Set([id]);
  edges.forEach(e => {
    if (!visibleEdge(e)) return;
    if (e.fromId === id) set.add(e.toId);
    if (e.toId === id) set.add(e.fromId);
  });
  return set;
}

/* ================= Drawing ================= */
function draw() {
  if (state.layout === "dag") drawDag();
  else drawLanes();
}

function arrowDefs() {
  const defs = el("defs");
  defs.innerHTML = `<marker id="arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8a94a6"/></marker>
    <marker id="arrHl" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b3402a"/></marker>`;
  return defs;
}

function edgeClass(e) {
  if (e.type === "successor") return "successor";
  if (e.type === "transmission") return "transmission";
  if (e.type === "colleague_pair") return "colleague";
  if (e.type === "rival") return "rival";
  if (e.basis === "explicit") return "teacher explicit";
  if (e.basis === "derived_list_order") return "teacher derived";
  return "teacher undecided";
}
function drawDag() {
  svg.innerHTML = "";
  svg.setAttribute("viewBox", viewBox.join(" "));
  svg.appendChild(arrowDefs());
  (dagGeom.columns || []).forEach(c => {
    const t = el("text", { x: c.x, y: 44, "text-anchor": "middle", class: "col-label" });
    t.textContent = c.nameHe; svg.appendChild(t);
    svg.appendChild(el("line", { x1: c.xRight, y1: 58, x2: c.xRight, y2: dagGeom.h - 20, class: "col-sep" }));
  });
  dagGeom.bands.forEach(b => {
    const t = el("text", { x: 74, y: b.y + b.height / 2, "text-anchor": "middle", class: "band-years" });
    t.textContent = b.label; svg.appendChild(t);
    svg.appendChild(el("line", { x1: 130, y1: b.y, x2: dagGeom.w - 20, y2: b.y, class: "band-sep" }));
  });
  const near = selected ? neighbors(selected) : null;
  edges.forEach(e => {
    if (!visibleEdge(e)) return;
    const a = byId.get(e.fromId), b = byId.get(e.toId);
    const hl = selected && (e.fromId === selected || e.toId === selected);
    const y1 = a.y + PILL_H / 2, y2 = b.y - PILL_H / 2, my = (y1 + y2) / 2;
    svg.appendChild(el("path", {
      d: `M${a.x},${y1} C${a.x},${my} ${b.x},${my} ${b.x},${y2}`,
      class: "edge " + edgeClass(e) + (hl ? " hl" : (near ? " dim" : "")),
      "marker-end": (e.type === "predecessor_or_teacher" || e.type === "transmission") ? `url(#${hl ? "arrHl" : "arr"})` : "",
    }));
  });
  nodes.forEach(n => {
    if (!visibleNode(n)) return;
    const dim = (near && !near.has(n.id)) || (!selected && placeFilter && n.placeId !== placeFilter);
    const rect = el("rect", {
      x: n.x - n.w / 2, y: n.y - PILL_H / 2, width: n.w, height: PILL_H, rx: PILL_H / 2,
      fill: tint(n.color), stroke: n.color,
      class: "pill" + (n.id === selected ? " selected" : (dim ? " dim" : "")),
    });
    const title = el("title"); title.textContent = `${n.nameHe} · ${n.placeHe}`; rect.appendChild(title);
    rect.addEventListener("click", ev => { ev.stopPropagation(); select(n.id); });
    svg.appendChild(rect);
    const t = el("text", { x: n.x, y: n.y + 1, class: "pill-label" + (dim ? " dim" : "") });
    if (n.nameHe.length > 22) { // very long name: gently compress into the pill
      t.setAttribute("textLength", n.w - 26);
      t.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    t.textContent = n.nameHe; svg.appendChild(t);
  });
}

function drawLanes() {
  svg.innerHTML = "";
  const H = laneGeom.length ? laneGeom[laneGeom.length - 1].y + laneGeom[laneGeom.length - 1].h + 30 : 1400;
  svg.setAttribute("viewBox", viewBox.join(" "));
  svg.dataset.h = H;
  periods.forEach((p, li) => {
    const y = laneGeom[li].y;
    svg.appendChild(el("rect", { x: 0, y, width: W, height: laneGeom[li].h, fill: li % 2 ? "#e6ebf2" : "#f7f9fc" }));
    const t = el("text", { x: W - 12, y: y + (state.layout === "generations" ? 34 : 24), "text-anchor": "end", class: "lane-label" + (state.layout === "generations" ? " big" : "") });
    t.textContent = p.nameHe; svg.appendChild(t);
    if (state.layout !== "global" && p.yearMin !== undefined) {
      const r = el("text", { x: 12, y: y + (state.layout === "generations" ? 34 : 24), "text-anchor": "start", class: "axis-label" });
      const fmt = formatGraphYear;
      r.textContent = `${fmt(p.yearMin)}–${fmt(p.yearMax)}`;
      svg.appendChild(r);
    }
  });
  for (let y = 0; state.layout === "global" && y <= 1000; y += 200) {
    svg.appendChild(el("line", { x1: xFor(y), y1: TOP - 18, x2: xFor(y), y2: H - 30, stroke: "#d8dee6", "stroke-dasharray": "3 5" }));
    const t = el("text", { x: xFor(y), y: TOP - 26, "text-anchor": "middle", class: "axis-label" });
    t.textContent = y === 0 ? "0" : y; svg.appendChild(t);
  }
  svg.appendChild(arrowDefs());
  const near = selected ? neighbors(selected) : null;
  edges.forEach(e => {
    if (!visibleEdge(e)) return;
    const a = byId.get(e.fromId), b = byId.get(e.toId);
    const hl = selected && (e.fromId === selected || e.toId === selected);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const d = state.layout === "generations"
      ? `M${a.x},${a.y} C${a.x},${my} ${b.x},${my} ${b.x},${b.y}`
      : `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
    svg.appendChild(el("path", {
      d,
      class: "edge " + edgeClass(e) + (hl ? " hl" : (near ? " dim" : "")),
      "marker-end": (e.type === "predecessor_or_teacher" || e.type === "transmission") ? `url(#${hl ? "arrHl" : "arr"})` : "",
    }));
  });
  nodes.forEach(n => {
    if (!visibleNode(n)) return;
    const c = el("circle", {
      cx: n.x, cy: n.y, r: n.r, fill: n.color,
      class: "node" + (n.id === selected ? " selected" : ((near && !near.has(n.id)) || (!selected && placeFilter && n.placeId !== placeFilter) ? " dim" : "")),
    });
    const title = el("title"); title.textContent = n.nameHe; c.appendChild(title);
    c.addEventListener("click", ev => { ev.stopPropagation(); select(n.id); });
    svg.appendChild(c);
    if (state.labels || n.id === selected || (near && near.has(n.id)) || n.degree >= 7) {
      const t = el("text", {
        x: n.x, y: n.y - n.r - 4, "text-anchor": "middle",
        class: "node-label" + (state.layout === "generations" ? " big" : "") + (near && !near.has(n.id) ? " dim" : ""),
      });
      t.textContent = n.nameHe; svg.appendChild(t);
      if (state.layout === "generations") {
        const pl = el("text", {
          x: n.x, y: n.y + n.r + 15, "text-anchor": "middle",
          class: "place-label" + (near && !near.has(n.id) ? " dim" : ""),
        });
        pl.textContent = n.placeHe; svg.appendChild(pl);
      }
    }
  });
}

/* ================= Selection and sage card ================= */
function select(id, center = false) {
  const n = byId.get(id);
  // Search/deep link into another period: open that period in the DAG.
  if (state.layout === "dag" && state.scope !== "all" && n.periodId !== state.scope) {
    state.scope = n.periodId;
    document.querySelectorAll("#period-chips .chip").forEach(c =>
      c.classList.toggle("active", c.dataset.scope === state.scope));
    layout();
  }
  selected = id;
  if (center) centerOn(n);
  const teachers = edges.filter(e => e.toId === id && e.type === "predecessor_or_teacher").map(e => byId.get(e.fromId));
  const students = edges.filter(e => e.fromId === id && e.type === "predecessor_or_teacher").map(e => byId.get(e.toId));
  const colleagues = edges.filter(e => e.type === "colleague_pair" && (e.fromId === id || e.toId === id))
    .map(e => byId.get(e.fromId === id ? e.toId : e.fromId));
  const transFrom = edges.filter(e => e.type === "transmission" && e.toId === id).map(e => byId.get(e.fromId));
  const transTo = edges.filter(e => e.type === "transmission" && e.fromId === id).map(e => byId.get(e.toId));
  const rivals = edges.filter(e => e.type === "rival" && (e.fromId === id || e.toId === id))
    .map(e => byId.get(e.fromId === id ? e.toId : e.fromId));
  const links = list => list.length
    ? list.map(m => `<button class="link" data-id="${esc(m.id)}">${esc(m.nameHe)}</button>`).join(G.listSeparator)
    : "—";
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const confHe = G.confidenceLevel[n.yeshivaConfidence] || "";
  const card = document.getElementById("card");
  card.hidden = false;
  card.innerHTML = `
    <button class="close" aria-label="${esc(G.cardClose)}">×</button>
    <h3>${esc(n.nameHe)}</h3>
    <div class="meta">${esc(n.periodLabelHe)} · ${esc(n.placeHe)}${n.yeshivaHe ? "<br/>" + esc(G.cardYeshiva) + esc(n.yeshivaHe) + (confHe ? " (" + esc(G.cardYeshivaConfidence) + esc(confHe) + ")" : "") : ""}<br/>
    ${n.roleHe ? esc(n.roleHe) + " · " : ""}${n.startYear == null && n.endYear == null ? formatGraphYear(null) : `${formatGraphYear(n.startYear)}–${formatGraphYear(n.endYear)}`}<br/>
    ${+n.sourceParagraph >= 0 ? esc(G.cardParagraph) + esc(n.sourceParagraphHe || gematriaLabel(n.sourceParagraph)) : esc(G.cardNotFromIggeret)}</div>
    <div class="rel">${esc(G.cardTeachers)}${links(teachers)}<br/>
    ${esc(G.cardStudents)}${links(students)}${colleagues.length ? `<br/>${esc(G.cardColleague)}${links(colleagues)}` : ""}${transFrom.length ? `<br/>${esc(G.cardTransmissionFrom)}${links(transFrom)}` : ""}${transTo.length ? `<br/>${esc(G.cardTransmissionTo)}${links(transTo)}` : ""}${rivals.length ? `<br/>${esc(G.cardRival)}${links(rivals)}` : ""}</div>
    ${n.notes ? `<div class="notes">${esc(n.notes)}</div>` : ""}`;
  card.querySelector(".close").addEventListener("click", () => { selected = null; card.hidden = true; draw(); syncUrl(); });
  card.querySelectorAll("button.link").forEach(b =>
    b.addEventListener("click", () => select(b.dataset.id, true)));
  draw(); syncUrl();
}

/* ================= Zoom and pan (viewBox) ================= */
let viewBox = [0, 0, W, 1400];
function fitView() {
  const rect = svg.getBoundingClientRect();
  const aspect = rect.height > 0 ? rect.height / rect.width : 0.62;
  if (state.layout === "dag") {
    // Fit to width with the top of the graph first: names stay readable,
    // scroll down for the rest.
    viewBox = [0, 0, dagGeom.w, dagGeom.w * aspect];
  } else {
    const H = laneGeom.length ? laneGeom[laneGeom.length - 1].y + laneGeom[laneGeom.length - 1].h + 30 : 1400;
    viewBox = [0, 0, W, H];
  }
  svg.setAttribute("viewBox", viewBox.join(" "));
}
function centerOn(n) {
  const w = Math.min(viewBox[2], 1000), h = w * 0.62;
  viewBox = [n.x - w / 2, n.y - h / 2, w, h];
  svg.setAttribute("viewBox", viewBox.join(" "));
}
const pointers = new Map();
let lastPinch = 0, moved = false;
svg.addEventListener("pointerdown", e => { pointers.set(e.pointerId, [e.clientX, e.clientY]); moved = false; svg.setPointerCapture(e.pointerId); });
svg.addEventListener("pointerup", e => { pointers.delete(e.pointerId); lastPinch = 0; });
svg.addEventListener("pointercancel", e => pointers.delete(e.pointerId));
svg.addEventListener("pointermove", e => {
  if (!pointers.has(e.pointerId)) return;
  const [px, py] = pointers.get(e.pointerId);
  if (Math.abs(e.clientX - px) + Math.abs(e.clientY - py) > 3) moved = true;
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  const rect = svg.getBoundingClientRect();
  const scale = viewBox[2] / rect.width;
  if (pointers.size === 1) {
    viewBox[0] -= (e.clientX - px) * scale;
    viewBox[1] -= (e.clientY - py) * scale;
    svg.setAttribute("viewBox", viewBox.join(" "));
  } else if (pointers.size === 2) {
    const pts = [...pointers.values()];
    const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]);
    if (lastPinch) zoomAt(d / lastPinch, (pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2);
    lastPinch = d;
  }
});
function contentSize() {
  if (state.layout === "dag") return { w: dagGeom.w, h: dagGeom.h };
  const H = laneGeom.length ? laneGeom[laneGeom.length - 1].y + laneGeom[laneGeom.length - 1].h + 30 : 1400;
  return { w: W, h: H };
}
function fitAll() {
  // Whole graph inside the screen, centered.
  const rect = svg.getBoundingClientRect();
  const aspect = rect.height > 0 ? rect.height / rect.width : 0.62;
  const { w, h } = contentSize();
  const vw = Math.max(w, h / aspect) * 1.02, vh = vw * aspect;
  viewBox = [(w - vw) / 2, (h - vh) / 2, vw, vh];
  svg.setAttribute("viewBox", viewBox.join(" "));
}
function zoomCenter(factor) {
  const rect = svg.getBoundingClientRect();
  zoomAt(factor, rect.left + rect.width / 2, rect.top + rect.height / 2);
}
document.getElementById("zoom-in").addEventListener("click", () => zoomCenter(1.35));
document.getElementById("zoom-out").addEventListener("click", () => zoomCenter(1 / 1.35));
document.getElementById("zoom-fit").addEventListener("click", fitAll);
document.addEventListener("keydown", e => {
  if (e.target.matches("input, textarea, select")) return;
  if (e.key === "+" || e.key === "=") zoomCenter(1.35);
  else if (e.key === "-" || e.key === "_") zoomCenter(1 / 1.35);
  else if (e.key === "0") fitAll();
});
function zoomAt(factor, clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  const fx = (clientX - rect.left) / rect.width, fy = (clientY - rect.top) / rect.height;
  const { w, h } = contentSize();
  const aspect = rect.height > 0 ? rect.height / rect.width : 0.62;
  const maxW = Math.max(w * 1.2, (h / aspect) * 1.05);
  const nw = Math.min(maxW, Math.max(260, viewBox[2] / factor));
  const nh = viewBox[3] * nw / viewBox[2];
  viewBox[0] += (viewBox[2] - nw) * fx;
  viewBox[1] += (viewBox[3] - nh) * fy;
  viewBox[2] = nw; viewBox[3] = nh;
  svg.setAttribute("viewBox", viewBox.join(" "));
}
svg.addEventListener("wheel", e => { e.preventDefault(); zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, e.clientX, e.clientY); }, { passive: false });
svg.addEventListener("dblclick", e => zoomAt(e.shiftKey ? 1 / 1.5 : 1.5, e.clientX, e.clientY));
svg.addEventListener("click", () => {
  if (!moved && selected) { selected = null; document.getElementById("card").hidden = true; draw(); syncUrl(); }
});
