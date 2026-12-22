/* שלד MapLibre למפת הדורות.
   שלוש שכבות נתונים: places (נקודות), tenures (חכמים פעילים), transitions (קשתות מעבר).
   הסינון לפי שנה ותקופה נעשה בביטויי filter של MapLibre — בלי לטעון נתונים מחדש. */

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

(async function () {
  const cfg = window.CONFIG;
  const state = {
    year: 200,
    periods: new Set(cfg.periods.map((p) => p.name_he)),
    playing: false,
    timer: null,
    tenures: [],
    cities: {},
  };

  // תוויות בעברית/ערבית דורשות תוסף RTL (בגרסאות MapLibre שלפני 6.9)
  try {
    if (maplibregl.getRTLTextPluginStatus?.() === "unavailable") {
      // ממתינים שהתוסף ייטען לפני יצירת המפה, אחרת התוויות נוצרות הפוכות
      // התוסף נמצא בתוך הפרויקט (vendor/) — העברית לא תלויה בשרת חיצוני (CDN)
      await maplibregl.setRTLTextPlugin("vendor/mapbox-gl-rtl-text.js", false);
    }
  } catch (e) { console.warn("RTL text plugin failed to load", e); }

  const map = new maplibregl.Map({
    container: "map",
    style: cfg.style,
    center: cfg.center,
    zoom: cfg.zoom,
  });
  map.addControl(new maplibregl.NavigationControl(), "top-left");
  map.addControl(new maplibregl.ScaleControl(), "bottom-left");

  const periodColor = [
    "match", ["get", "period_he"],
    ...cfg.periods.flatMap((p) => [p.name_he, p.color]),
    "#666666",
  ];

  function yearFilter() {
    return ["all",
      ["<=", ["get", "year_start_ce"], state.year],
      [">=", ["get", "year_end_ce"], state.year],
    ];
  }
  function periodFilter() {
    return ["in", ["get", "period_he"], ["literal", [...state.periods]]];
  }
  function applyFilters() {
    if (!map.getLayer("tenures")) return;
    map.setFilter("tenures", ["all", yearFilter(), periodFilter()]);
    // מעבר מוצג כשהשנה בתוך חלון המעבר (מהתחלת הקודם ועד סוף הממשיך)
    if (map.getLayer("transitions")) map.setFilter("transitions", ["all",
      ["<=", ["get", "from_year_start_ce"], state.year],
      [">=", ["get", "to_year_end_ce"], state.year],
      periodFilter(),
    ]);
    renderActiveList();
  }
  function escHtml(t) {
    return String(t ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  function fmtYear(y) {
    return y < 0 ? `${-y} לפנה״ס` : `שנת ${y}`;
  }

  function renderActiveList() {
    const active = state.tenures
      .filter((f) => {
        const p = f.properties;
        return p.year_start_ce <= state.year && p.year_end_ce >= state.year
          && state.periods.has(p.period_he);
      })
      .sort((a, b) => a.properties.generation_order - b.properties.generation_order);
    document.getElementById("year-label").textContent = fmtYear(state.year);
    document.getElementById("active-label").textContent =
      `${active.length} חכמים פעילים`;
    document.getElementById("active-list").innerHTML = active.map((f) => {
      const p = f.properties;
      const color = cfg.periods.find((x) => x.name_he === p.period_he)?.color || "#666";
      return `<li data-lon="${escHtml(f.geometry.coordinates[0])}" data-lat="${escHtml(f.geometry.coordinates[1])}" data-place="${escHtml(p.place_id || "")}">
        <span class="dot" style="background:${escHtml(color)}"></span>
        <b>${escHtml(p.name_he)}</b> · ${escHtml(p.role_he)} · ${escHtml(p.place_he)}
        <span class="years">${escHtml(p.year_start_ce)}–${escHtml(p.year_end_ce)}</span></li>`;
    }).join("");
    document.querySelectorAll("#active-list li").forEach((li) => {
      li.addEventListener("click", () => {
        map.flyTo({ center: [+li.dataset.lon, +li.dataset.lat], zoom: 7 });
        if (li.dataset.place) openCityCard(li.dataset.place);
      });
    });
  }


  // --- כרטיס עיר: אילוסטרציה + פרטים מ־data/cities.json ---
  function esc(t) {
    return String(t ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function openCityCard(placeId) {
    const c = state.cities[placeId];
    const el = document.getElementById("city-card");
    if (!c || !el) return;
    const imgs = c.illustration == null ? []
      : Array.isArray(c.illustration) ? c.illustration : [c.illustration];
    const caps = Array.isArray(c.illustration_caption_he)
      ? c.illustration_caption_he : [c.illustration_caption_he || ""];
    const confHe = { high: "ביטחון גבוה", medium: "ביטחון בינוני", low: "ביטחון נמוך" }[c.confidence] || "";
    el.innerHTML = `
      <button id="city-close" type="button" aria-label="סגור כרטיס עיר">✕</button>
      <h2>${esc(c.name_he)}</h2>
      <div class="city-period">${esc(c.period_label || "")}</div>
      ${imgs.map((src, i) => `<figure><img src="${esc((window.CITY_IMAGES || {})[src.split("/").pop().replace(/\.[^.]+$/, "")] || src)}" alt="אילוסטרציה של ${esc(c.name_he)}" loading="lazy" />
        <figcaption>${esc(caps[i] || "")}</figcaption></figure>`).join("")}
      ${imgs.length === 0 ? `<p class="city-noimg">אין אילוסטרציה — המקום לא מזוהה בוודאות.</p>` : ""}
      <dl>
        <dt>אכלוס יהודי</dt><dd>${esc(c.jewish_presence || "")}</dd>
        <dt>מרכז תורה</dt><dd>${esc(c.torah_center_years || "")}</dd>
      </dl>
      <p>${esc(c.summary_he || "")}</p>
      <ul>${(c.key_facts || []).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
      <p class="city-uncertainty">${esc(confHe)}${c.uncertainty_note ? " · " + esc(c.uncertainty_note) : ""}</p>
      ${(c.sources || []).length ? `<p class="city-sources">מקורות: ${c.sources.map((u, i) =>
        `<a href="${esc(u)}" target="_blank" rel="noopener">[${i + 1}]</a>`).join(" ")}</p>` : ""}`;
    el.hidden = false;
    el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    document.getElementById("city-close").addEventListener("click", () => { el.hidden = true; });
  }

  map.on("load", async () => {
    const tenures = await (await fetch(cfg.data.tenures)).json();
    state.tenures = tenures.features;
    try { state.cities = await (await fetch(cfg.data.cities)).json(); }
    catch (e) { console.warn("cities.json failed to load", e); }

    map.addSource("places", { type: "geojson", data: cfg.data.places });
    map.addSource("tenures", { type: "geojson", data: tenures });
    map.addSource("transitions", { type: "geojson", data: cfg.data.transitions });

    // קשתות מעבר בין מרכזים (מתחת לנקודות)
    map.addLayer({
      id: "transitions", type: "line", source: "transitions",
      paint: {
        "line-color": periodColor, "line-width": 1.6,
        "line-opacity": 0.55, "line-dasharray": [2, 1.5],
      },
    });
    // מקומות: נקודה קבועה + תווית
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
        "text-field": ["get", "name_he"], "text-size": 13,
        // חייב להיות גופן ששרת ה־glyphs של מפת הרקע מכיר (OpenFreeMap: Noto Sans),
        // אחרת התוויות לא נטענות. ברירת המחדל של MapLibre היא Open Sans.
        "text-font": ["Noto Sans Regular"],
        "text-offset": [0, 1.1], "text-anchor": "top",
      },
      paint: { "text-halo-color": "#ffffff", "text-halo-width": 1.4 },
    });
    // חכמים פעילים בשנה הנבחרת; גודל לפי ודאות תארוך (דוגמה לעיצוב לפי מאפיין)
    map.addLayer({
      id: "tenures", type: "circle", source: "tenures",
      paint: {
        "circle-radius": ["match", ["get", "date_confidence"],
          "high", 7, "medium", 6, 5],
        "circle-color": periodColor,
        "circle-opacity": 0.9,
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.4,
      },
    });

    // חלוניות מידע
    map.on("click", "tenures", (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(`<div dir="rtl"><b>${escHtml(p.name_he)}</b><br>
          ${escHtml(p.period_he)} · ${escHtml(p.role_he)}<br>${escHtml(p.place_he)}, ${escHtml(p.year_start_ce)}–${escHtml(p.year_end_ce)}<br>
          <small>${escHtml(p.notes || "")}</small><br>
          <small>${+p.source_paragraph >= 0 ? `מקור: אגרת רב שרירא, פסקה ${escHtml(p.source_paragraph_he || gematria(p.source_paragraph))}` : "מקור: לא מהאגרת (ראה הערה)"}</small></div>`)
        .addTo(map);
    });
    const onPlaceClick = (e) => {
      const p = e.features[0].properties;
      if (state.cities[p.place_id]) { openCityCard(p.place_id); return; }
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(`<div dir="rtl"><b>${escHtml(p.name_he)}</b> (${escHtml(p.name_en)})<br>
          ${escHtml(p.modern_name)}<br><small>${escHtml(p.identification_note)}</small></div>`)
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

  // --- בקרות ---
  const yearInput = document.getElementById("year");
  yearInput.addEventListener("input", () => {
    state.year = +yearInput.value;
    applyFilters();
  });

  const periodsEl = document.getElementById("periods");
  periodsEl.innerHTML = cfg.periods.map((p) =>
    `<label><input type="checkbox" value="${escHtml(p.name_he)}" checked />
      <span class="dot" style="background:${escHtml(p.color)}"></span>${escHtml(p.name_he)}</label>`).join("");
  periodsEl.addEventListener("change", (e) => {
    e.target.checked ? state.periods.add(e.target.value)
                     : state.periods.delete(e.target.value);
    applyFilters();
  });

  const setVis = (layer, on) => {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, "visibility", on ? "visible" : "none");
  };
  document.getElementById("toggle-transitions").addEventListener("change", (e) =>
    setVis("transitions", e.target.checked));
  document.getElementById("toggle-places").addEventListener("change", (e) => {
    setVis("places", e.target.checked);
    setVis("place-labels", e.target.checked);
  });

  const playBtn = document.getElementById("play");
  playBtn.addEventListener("click", () => {
    state.playing = !state.playing;
    playBtn.textContent = state.playing ? "⏸" : "▶";
    if (state.playing) {
      if (state.year >= cfg.yearMax) state.year = cfg.yearMin;
      state.timer = setInterval(() => {
        state.year += cfg.playStepYears;
        if (state.year >= cfg.yearMax) {
          state.year = cfg.yearMax;
          playBtn.click();
        }
        yearInput.value = state.year;
        applyFilters();
      }, cfg.playIntervalMs);
    } else {
      clearInterval(state.timer);
    }
  });
})();
