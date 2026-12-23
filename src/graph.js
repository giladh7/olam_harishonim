// השתלשלות הדורות: ברירת מחדל תרשים DAG נקי — תקופה אחת פתוחה,
// שורות דור (generation_band) × עמודות ישיבה (yeshiva_he),
// צמתים גדולים עם שם בפנים. קו רב מפורש מלא עם חץ, נגזר מקווקו עם חץ,
// לא הוברר מקו־נקודה עם חץ, "הבא ברשימה" מנוקד בלי חץ וכבוי כברירת
// מחדל, יריבות אדומה מקווקוות בלי חץ. פריסות ישנות ב"אפשרויות נוספות".
// SVG עצמי בלי ספריות חיצוניות.
"use strict";
const W = 2400, TOP = 70, LEFT = 130, RIGHT = 40;
let laneGeom = []; // {y,h} לכל תקופה בפריסות הישנות
let dagGeom = { w: 1200, h: 1400, bands: [] }; // רצועות תקופה ב־DAG
const YEAR_MIN = -80, YEAR_MAX = 1060;
const xFor = y => LEFT + (y - YEAR_MIN) / (YEAR_MAX - YEAR_MIN) * (W - LEFT - RIGHT);

// מספר פסקה בתצוגה עברית בגימטריה: 44 -> מ"ד, 15 -> ט"ו, 16 -> ט"ז
function gematria(n) {
  n = parseInt(n, 10);
  if (!(n > 0)) return String(n);
  const ones = "אבגדהוזחט", tens = "יכלמנסעפצ", hund = {100:"ק",200:"ר",300:"ש",400:"ת"};
  let out = "";
  while (n >= 400) { out += "ת"; n -= 400; }
  if (n >= 100) { out += hund[Math.floor(n/100)*100]; n %= 100; }
  if (n === 15) out += "טו";
  else if (n === 16) out += "טז";
  else {
    if (n >= 10) { out += tens[Math.floor(n/10)-1]; n %= 10; }
    if (n) out += ones[n-1];
  }
  return out.length === 1 ? out + "׳" : out.slice(0,-1) + '"' + out.slice(-1);
}

const svg = document.getElementById("graph");
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs = {}) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
};
// צבע מילוי רך מתוך צבע התקופה (ערבוב עם רקע בהיר)
function tint(hex, f = 0.82) {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const mix = v => Math.round(v + (250 - v) * f);
  return `rgb(${c.map(mix).join(",")})`;
}

let nodes = [], edges = [], byId = new Map(), periods = [];
let selected = null;
let placeFilter = null; // place_id מהקישור העמוק: מדגיש את חכמי העיר
const urlParams = new URLSearchParams(location.search);
const state = {
  layout: "dag", scope: null, // scope: period_id או "all" (ב־DAG)
  successor: false, labels: true, year: Math.max(-60, Math.min(1040, parseInt(urlParams.get("year"), 10) || 1040)), periods: new Set(),
};

fetch("data/graph.json").then(r => r.json()).then(data => {
  nodes = data.nodes; edges = data.edges; periods = data.periods;
  byId = new Map(nodes.map(n => [n.id, n]));
  periods.forEach(p => state.periods.add(p.id));
  state.scope = periods[0].id; // פתיחה לא עמוסה: תקופה אחת (תנאים)
  buildControls(); layout(); draw(); fitView();
  // קישור עמוק: ?sage=&place=&year= באותה צורה כמו במפה
  const sageParam = urlParams.get("sage"), placeParam = urlParams.get("place");
  if (placeParam && nodes.some(n => n.place_id === placeParam)) placeFilter = placeParam;
  if (sageParam && byId.has(sageParam)) {
    const n = byId.get(sageParam);
    if (state.year < n.year_start) { state.year = n.year_start; syncYearInput(); }
    select(sageParam, true);
  } else if (placeFilter) {
    state.scope = "all";
    document.querySelectorAll("#period-chips .chip").forEach(c =>
      c.classList.toggle("active", c.dataset.scope === "all"));
    layout(); draw(); fitView(); syncUrl();
  } else syncUrl();
}).catch(err => {
  const confHe = { high: "גבוה", medium: "בינוני", low: "נמוך" }[n.yeshiva_confidence] || "";
  const card = document.getElementById("card");
  card.hidden = false;
  card.textContent = "שגיאה בטעינת data/graph.json — יש להריץ שרת מקומי (py -m http.server 8000).";
  console.error(err);
});

function layout() {
  if (state.layout === "dag") layoutDag();
  else if (state.layout === "generations") layoutGenerations();
  else layoutLanes(state.layout === "spaced");
}

/* ================= DAG שכבתי =================
   שכבה = אורך המסלול הארוך ביותר מהשורשים בקשרי רב→תלמיד בתוך התקופה,
   כך שכל חץ יורד לפחות שכבה אחת. סידור בתוך שכבה: מעברי barycenter
   (מיקום ממוצע של הרבנים/התלמידים) למזעור חציית קווים, קריאה מימין לשמאל.
   ב"הכול" התקופות נערמות כרצועות זו אחר זו, כל אחת DAG משלה. */
const PILL_H = 46, LAYER_H = 112, GAP_X = 24, BAND_HEAD = 64;
const pillW = n => Math.max(96, Math.min(248, 38 + n.name.length * 10.2));

const YESHIVA_ORDER = ["ירושלים","יבנה","אושא","ציפורי","טבריה","לוד","בני ברק","קיסריה","נציבין",
  "גליל (אזור, בלי ישיבה מסוימת)","נהרדעא","שלחי","פומבדיתא","מחוזא","סורא / מתא מחסיא","נרש",
  "בי חתים","אמוציא","רוב","פירוז שאבור","בגדאד","ראשי הגולה"];
function layoutDag() {
  // שורות דור (generation_band) × עמודות ישיבה (yeshiva_he).
  // בתקופה אחת — רק חכמיה; ב"הכול" — כל החוליות באותן שורות דור,
  // כך שישיבות מקבילות נראות זו לצד זו. שום תאריך לא משתנה מהפריסה.
  const shown = state.scope === "all" ? nodes : nodes.filter(n => n.period_id === state.scope);
  const colsPresent = [...new Set(shown.map(n => n.yeshiva || n.place))].sort((a, b) => {
    const ia = YESHIVA_ORDER.indexOf(a), ib = YESHIVA_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, "he");
  });
  // תא צפוף (למשל גליל בתנאים) גולש לתת־עמודות בתוך עמודת הישיבה,
  // עד 6 חכמים בתת־עמודה, כדי ששורת דור לא תהיה גבוהה מדי.
  const MAX_STACK = 6;
  const cellCount = new Map();
  shown.forEach(n => {
    const k = n.generation_band + "|" + (n.yeshiva || n.place);
    cellCount.set(k, (cellCount.get(k) || 0) + 1);
  });
  const subCols = new Map(colsPresent.map(c => [c, Math.max(1,
    ...[...cellCount.entries()].filter(([k]) => k.endsWith("|" + c))
      .map(([, v]) => Math.ceil(v / MAX_STACK)))]));
  const colW = new Map(colsPresent.map(c => [c,
    subCols.get(c) * Math.max(176, ...shown.filter(n => (n.yeshiva || n.place) === c).map(n => pillW(n) + 36))]));
  const MARGIN = 150, HEAD = 96;
  const canvasW = MARGIN + colsPresent.reduce((sum, c) => sum + colW.get(c), 0) + 40;
  // עמודות מימין לשמאל (קריאה עברית)
  const columns = []; let xRight = canvasW - 40;
  colsPresent.forEach(c => {
    const w = colW.get(c);
    columns.push({ name: c, x: xRight - w / 2, width: w, xRight, sub: subCols.get(c) });
    xRight -= w;
  });
  const colOf = new Map(columns.map(c => [c.name, c]));
  const bandNums = [...new Set(shown.map(n => n.generation_band))].sort((a, b) => a - b);
  const bands = []; let y = HEAD;
  bandNums.forEach(band => {
    const inBand = shown.filter(n => n.generation_band === band);
    const cells = new Map();
    inBand.forEach(n => {
      const c = n.yeshiva || n.place;
      if (!cells.has(c)) cells.set(c, []);
      cells.get(c).push(n);
    });
    cells.forEach(cell => cell.sort((a, b) =>
      a.period_order - b.period_order || a.generation_order - b.generation_order));
    const maxStack = Math.max(1, ...[...cells.values()].map(c => Math.min(MAX_STACK, c.length)));
    const height = maxStack * (PILL_H + 18) + 30;
    cells.forEach((cell, c) => cell.forEach((n, i) => {
      const col = colOf.get(c), subW = col.width / col.sub;
      n.w = pillW(n);
      n.x = col.xRight - (Math.floor(i / MAX_STACK) + 0.5) * subW;
      n.y = y + 24 + (i % MAX_STACK) * (PILL_H + 18) + PILL_H / 2;
    }));
    const y0 = band * 30 - 60;
    bands.push({ band, y, height, label: `${y0 < 0 ? -y0 + " לפנה״ס" : y0}–${y0 + 29}` });
    y += height;
  });
  dagGeom = { w: canvasW, h: y + 30, bands, columns };
}

// סדר דורות (ישן): תקופות זו אחר זו מלמעלה למטה; בתוך כל תקופה שורות לפי
// סדר הרשימה (generation_order), עד 8 חכמים בשורה.
function layoutGenerations() {
  laneGeom = [];
  const PER_ROW = 8, ROW_H = 118, HEADER = 52, GAP = 240;
  const X_MIN = 190, X_MAX = W - 190;
  const teacherOf = new Map(), prevOf = new Map();
  edges.forEach(e => {
    if (e.type === "successor") prevOf.set(e.to, e.from);
    else if (e.type === "colleague_pair") { /* זוג בני־דור: לא רב ולא קודם */ }
    else {
      if (!teacherOf.has(e.to)) teacherOf.set(e.to, []);
      teacherOf.get(e.to).push(e.from);
    }
  });
  const placed = new Map();
  let yCursor = 30;
  periods.forEach((p, li) => {
    const lane = nodes.filter(n => n.period_id === p.id)
      .sort((a, b) => a.generation_order - b.generation_order);
    p.year_min = Math.min(...lane.map(n => n.year_start));
    p.year_max = Math.max(...lane.map(n => n.year_end));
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
        .sort((a, b) => a.place.localeCompare(b.place, "he") || a.generation_order - b.generation_order);
      if (!anchored.length) {
        const total = (row.length - 1) * GAP;
        free.forEach((n, i) => { n.wantX = W / 2 - total / 2 + i * GAP; });
      } else {
        free.forEach(n => { n.wantX = W / 2 + (n.generation_order % 5 - 2) * GAP; });
      }
      const sorted = row.slice().sort((a, b) => a.wantX - b.wantX || a.generation_order - b.generation_order);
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

// פריסות זמן (ישנות): X לפי אמצע טווח הפעילות; שורות־משנה בתוך שורת התקופה.
function layoutLanes(spaced) {
  laneGeom = [];
  const lanes = new Map(periods.map(p => [p.id, []]));
  nodes.forEach(n => lanes.get(n.period_id).push(n));
  periods.forEach((p, li) => {
    const lane = lanes.get(p.id).sort((a, b) => a.year_mid - b.year_mid || a.generation_order - b.generation_order);
    p.year_min = Math.min(...lane.map(n => n.year_start));
    p.year_max = Math.max(...lane.map(n => n.year_end));
    const rowsEndX = [];
    lane.forEach((n, i) => {
      if (spaced) {
        const t = p.year_max > p.year_min
          ? (n.year_mid - p.year_min) / (p.year_max - p.year_min) : 0.5;
        const rank = lane.length > 1 ? i / (lane.length - 1) : 0.5;
        n.x = LEFT + (0.35 * t + 0.65 * rank) * (W - LEFT - RIGHT);
      } else {
        n.x = xFor(n.year_mid);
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

/* ================= קישור עמוק והקשר ================= */
function syncUrl() {
  const q = new URLSearchParams();
  if (selected) q.set("sage", selected);
  const place = selected ? byId.get(selected)?.place_id : placeFilter;
  if (place) q.set("place", place);
  q.set("year", state.year);
  history.replaceState(null, "", "?" + q.toString());
}
function syncYearInput() {
  const year = document.getElementById("year");
  if (year) year.value = state.year;
  const label = document.getElementById("year-label");
  if (label) label.textContent = state.year < 0 ? `${-state.year} לפנה״ס` : state.year;
}

/* ================= ממשק ================= */
function buildControls() {
  // רשימת תוצאות מותאמת (לא datalist — לא אמין במגע בטלפון):
  // הקלדה מציגה עד 8 תוצאות מתחת לתיבה, לחיצה/מגע בוחר.
  const normName = t => String(t || "").replace(/[״׳"'`]/g, "").replace(/\s+/g, " ").trim();
  const escSearch = t => String(t ?? "").replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const searchInput = document.getElementById("search");
  const searchBox = document.getElementById("search-results");
  const searchItems = nodes.slice()
    .sort((a, b) => a.name.localeCompare(b.name, "he"))
    .map(n => ({ name: n.name, sub: `${n.place}, ${n.year_start}–${n.year_end}`, id: n.id }));
  const searchMatches = q => searchItems
    .map(it => {
      const n = normName(it.name);
      const rank = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : -1;
      return { it, rank };
    })
    .filter(x => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.it.name.localeCompare(b.it.name, "he"))
    .slice(0, 8)
    .map(x => x.it);
  const hideSearch = () => { searchBox.hidden = true; searchBox.innerHTML = ""; };
  const chooseSearch = it => {
    searchInput.value = it.name; hideSearch(); searchInput.blur(); select(it.id, true);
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
      b.innerHTML = `<b>${escSearch(it.name)}</b> <span class="search-sub">${escSearch(it.sub)}</span>`;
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
  // כפתורי תקופה — הבחירה היחידה בממשק הראשי
  const chips = document.getElementById("period-chips");
  const mkChip = (value, label, color) => {
    const b = document.createElement("button");
    b.className = "chip" + (state.scope === value ? " active" : "");
    b.dataset.scope = value;
    b.innerHTML = (color ? `<span class="dot" style="background:${color}"></span>` : "") + label;
    b.addEventListener("click", () => {
      state.scope = value;
      if (state.layout !== "dag") { // בחירת תקופה מחזירה לתרשים הנקי
        state.layout = "dag";
        document.querySelector('input[name="layout"][value="dag"]').checked = true;
      }
      chips.querySelectorAll(".chip").forEach(c => c.classList.toggle("active", c.dataset.scope === value));
      layout(); draw(); fitView(); syncUrl();
    });
    chips.appendChild(b);
  };
  periods.forEach(p => mkChip(p.id, p.name, p.color));
  mkChip("all", "הכול", null);

  const adv = document.getElementById("advanced");
  const toggle = document.getElementById("advanced-toggle");
  toggle.addEventListener("click", () => {
    adv.hidden = !adv.hidden;
    toggle.setAttribute("aria-expanded", String(!adv.hidden));
  });
  const box = document.getElementById("periods");
  periods.forEach(p => {
    const label = document.createElement("label");
    label.innerHTML = `<input type="checkbox" checked /> <span class="period-dot" style="background:${p.color}"></span>${p.name}`;
    label.querySelector("input").addEventListener("change", e => {
      e.target.checked ? state.periods.add(p.id) : state.periods.delete(p.id);
      draw();
    });
    box.appendChild(label);
  });
  const bind = (id, key) => document.getElementById(id).addEventListener("change", e => { state[key] = e.target.checked; draw(); });
  bind("toggle-successor", "successor"); bind("toggle-labels", "labels");
  document.querySelectorAll('input[name="layout"]').forEach(r =>
    r.addEventListener("change", e => {
      if (!e.target.checked) return;
      state.layout = e.target.value; layout(); draw(); fitView();
    }));
  const year = document.getElementById("year");
  syncYearInput();
  year.addEventListener("input", () => {
    state.year = +year.value;
    document.getElementById("year-label").textContent =
      state.year < 0 ? `${-state.year} לפנה״ס` : state.year;
    draw(); syncUrl();
  });
}

const visibleNode = n => n.year_start <= state.year && (state.layout === "dag"
  ? (state.scope === "all" || n.period_id === state.scope)
  : state.periods.has(n.period_id));
const visibleEdge = e => (e.type !== "successor" || state.successor)
  && visibleNode(byId.get(e.from)) && visibleNode(byId.get(e.to));

function neighbors(id) {
  const set = new Set([id]);
  edges.forEach(e => {
    if (!visibleEdge(e)) return;
    if (e.from === id) set.add(e.to);
    if (e.to === id) set.add(e.from);
  });
  return set;
}

/* ================= ציור ================= */
function draw() {
  if (state.layout === "dag") drawDag();
  else drawLanes();
}

function arrowDefs() {
  const defs = el("defs");
  defs.innerHTML = `<marker id="arr" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#8d8271"/></marker>
    <marker id="arrHl" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#b3402a"/></marker>`;
  return defs;
}

function edgeClass(e) {
  if (e.type === "successor") return "successor";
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
  const fmt = v => v < 0 ? `${-v} לפנה״ס` : `${v}`;
  (dagGeom.columns || []).forEach(c => {
    const t = el("text", { x: c.x, y: 44, "text-anchor": "middle", class: "col-label" });
    t.textContent = c.name; svg.appendChild(t);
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
    const a = byId.get(e.from), b = byId.get(e.to);
    const hl = selected && (e.from === selected || e.to === selected);
    const y1 = a.y + PILL_H / 2, y2 = b.y - PILL_H / 2, my = (y1 + y2) / 2;
    svg.appendChild(el("path", {
      d: `M${a.x},${y1} C${a.x},${my} ${b.x},${my} ${b.x},${y2}`,
      class: "edge " + edgeClass(e) + (hl ? " hl" : (near ? " dim" : "")),
      "marker-end": e.type === "predecessor_or_teacher" ? `url(#${hl ? "arrHl" : "arr"})` : "",
    }));
  });
  nodes.forEach(n => {
    if (!visibleNode(n)) return;
    const dim = (near && !near.has(n.id)) || (!selected && placeFilter && n.place_id !== placeFilter);
    const rect = el("rect", {
      x: n.x - n.w / 2, y: n.y - PILL_H / 2, width: n.w, height: PILL_H, rx: PILL_H / 2,
      fill: tint(n.color), stroke: n.color,
      class: "pill" + (n.id === selected ? " selected" : (dim ? " dim" : "")),
    });
    const title = el("title"); title.textContent = `${n.name} · ${n.place}`; rect.appendChild(title);
    rect.addEventListener("click", ev => { ev.stopPropagation(); select(n.id); });
    svg.appendChild(rect);
    const t = el("text", { x: n.x, y: n.y + 1, class: "pill-label" + (dim ? " dim" : "") });
    if (n.name.length > 22) { // שם ארוך במיוחד: דחיסה עדינה לתוך הגלולה
      t.setAttribute("textLength", n.w - 26);
      t.setAttribute("lengthAdjust", "spacingAndGlyphs");
    }
    t.textContent = n.name; svg.appendChild(t);
  });
}

function drawLanes() {
  svg.innerHTML = "";
  const H = laneGeom.length ? laneGeom[laneGeom.length - 1].y + laneGeom[laneGeom.length - 1].h + 30 : 1400;
  svg.setAttribute("viewBox", viewBox.join(" "));
  svg.dataset.h = H;
  periods.forEach((p, li) => {
    const y = laneGeom[li].y;
    svg.appendChild(el("rect", { x: 0, y, width: W, height: laneGeom[li].h, fill: li % 2 ? "#f1ead9" : "#fbf7ec" }));
    const t = el("text", { x: W - 12, y: y + (state.layout === "generations" ? 34 : 24), "text-anchor": "end", class: "lane-label" + (state.layout === "generations" ? " big" : "") });
    t.textContent = p.name; svg.appendChild(t);
    if (state.layout !== "global" && p.year_min !== undefined) {
      const r = el("text", { x: 12, y: y + (state.layout === "generations" ? 34 : 24), "text-anchor": "start", class: "axis-label" });
      const fmt = v => v < 0 ? `${-v} לפנה״ס` : `${v}`;
      r.textContent = `${fmt(p.year_min)}–${fmt(p.year_max)}`;
      svg.appendChild(r);
    }
  });
  for (let y = 0; state.layout === "global" && y <= 1000; y += 200) {
    svg.appendChild(el("line", { x1: xFor(y), y1: TOP - 18, x2: xFor(y), y2: H - 30, stroke: "#ddd2bd", "stroke-dasharray": "3 5" }));
    const t = el("text", { x: xFor(y), y: TOP - 26, "text-anchor": "middle", class: "axis-label" });
    t.textContent = y === 0 ? "0" : y; svg.appendChild(t);
  }
  svg.appendChild(arrowDefs());
  const near = selected ? neighbors(selected) : null;
  edges.forEach(e => {
    if (!visibleEdge(e)) return;
    const a = byId.get(e.from), b = byId.get(e.to);
    const hl = selected && (e.from === selected || e.to === selected);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const d = state.layout === "generations"
      ? `M${a.x},${a.y} C${a.x},${my} ${b.x},${my} ${b.x},${b.y}`
      : `M${a.x},${a.y} C${mx},${a.y} ${mx},${b.y} ${b.x},${b.y}`;
    svg.appendChild(el("path", {
      d,
      class: "edge " + edgeClass(e) + (hl ? " hl" : (near ? " dim" : "")),
      "marker-end": e.type === "predecessor_or_teacher" ? `url(#${hl ? "arrHl" : "arr"})` : "",
    }));
  });
  nodes.forEach(n => {
    if (!visibleNode(n)) return;
    const c = el("circle", {
      cx: n.x, cy: n.y, r: n.r, fill: n.color,
      class: "node" + (n.id === selected ? " selected" : ((near && !near.has(n.id)) || (!selected && placeFilter && n.place_id !== placeFilter) ? " dim" : "")),
    });
    const title = el("title"); title.textContent = n.name; c.appendChild(title);
    c.addEventListener("click", ev => { ev.stopPropagation(); select(n.id); });
    svg.appendChild(c);
    if (state.labels || n.id === selected || (near && near.has(n.id)) || n.degree >= 7) {
      const t = el("text", {
        x: n.x, y: n.y - n.r - 4, "text-anchor": "middle",
        class: "node-label" + (state.layout === "generations" ? " big" : "") + (near && !near.has(n.id) ? " dim" : ""),
      });
      t.textContent = n.name; svg.appendChild(t);
      if (state.layout === "generations") {
        const pl = el("text", {
          x: n.x, y: n.y + n.r + 15, "text-anchor": "middle",
          class: "place-label" + (near && !near.has(n.id) ? " dim" : ""),
        });
        pl.textContent = n.place; svg.appendChild(pl);
      }
    }
  });
}

/* ================= בחירה וכרטיס ================= */
function fmtYear(y) { return y < 0 ? `${-y} לפנה״ס` : `${y}`; }
function select(id, center = false) {
  const n = byId.get(id);
  // חיפוש/קישור לתקופה אחרת: פותחים את התקופה שלו בתרשים
  if (state.layout === "dag" && state.scope !== "all" && n.period_id !== state.scope) {
    state.scope = n.period_id;
    document.querySelectorAll("#period-chips .chip").forEach(c =>
      c.classList.toggle("active", c.dataset.scope === state.scope));
    layout();
  }
  selected = id;
  if (center) centerOn(n);
  const teachers = edges.filter(e => e.to === id && e.type === "predecessor_or_teacher").map(e => byId.get(e.from));
  const students = edges.filter(e => e.from === id && e.type === "predecessor_or_teacher").map(e => byId.get(e.to));
  const colleagues = edges.filter(e => e.type === "colleague_pair" && (e.from === id || e.to === id))
    .map(e => byId.get(e.from === id ? e.to : e.from));
  const rivals = edges.filter(e => e.type === "rival" && (e.from === id || e.to === id))
    .map(e => byId.get(e.from === id ? e.to : e.from));
  const links = list => list.length
    ? list.map(m => `<button class="link" data-id="${esc(m.id)}">${esc(m.name)}</button>`).join("، ")
    : "—";
  const esc = t => String(t ?? "").replace(/[&<>"]/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const confHe = { high: "גבוה", medium: "בינוני", low: "נמוך" }[n.yeshiva_confidence] || "";
  const card = document.getElementById("card");
  card.hidden = false;
  card.innerHTML = `
    <button class="close" aria-label="סגירה">×</button>
    <h3>${esc(n.name)}</h3>
    <div class="meta">${esc(n.period)} · ${esc(n.place)}${n.yeshiva ? "<br/>ישיבה: " + esc(n.yeshiva) + (confHe ? " (ביטחון שיוך: " + confHe + ")" : "") : ""}<br/>
    ${n.role ? esc(n.role) + " · " : ""}${fmtYear(n.year_start)}–${fmtYear(n.year_end)}<br/>
    ${+n.source_paragraph >= 0 ? "פסקה באגרת: " + esc(n.source_paragraph_he || gematria(n.source_paragraph)) : "מקור: לא מהאגרת (ראה הערה)"}</div>
    <div class="rel">רב/קודם: ${links(teachers)}<br/>
    תלמידים/ממשיכים: ${links(students)}${colleagues.length ? `<br/>בן־זוג: ${links(colleagues)}` : ""}${rivals.length ? `<br/>יריב מקביל: ${links(rivals)}` : ""}</div>
    ${n.notes ? `<div class="notes">${esc(n.notes)}</div>` : ""}`;
  card.querySelector(".close").addEventListener("click", () => { selected = null; card.hidden = true; draw(); syncUrl(); });
  card.querySelectorAll("button.link").forEach(b =>
    b.addEventListener("click", () => select(b.dataset.id, true)));
  draw(); syncUrl();
}

/* ================= זום וגרירה (viewBox) ================= */
let viewBox = [0, 0, W, 1400];
function fitView() {
  const rect = svg.getBoundingClientRect();
  const aspect = rect.height > 0 ? rect.height / rect.width : 0.62;
  if (state.layout === "dag") {
    // התאמה לרוחב, תחילת התרשים למעלה — שמות קריאים, גוללים למטה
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
  // כל התרשים בתוך המסך, ממורכז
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
