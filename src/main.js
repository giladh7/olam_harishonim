/* שלד MapLibre למפת הדורות.
   שלוש שכבות נתונים: places (נקודות), tenures (חכמים פעילים), transitions (קשתות מעבר).
   הסינון לפי שנה ותקופה נעשה בביטויי filter של MapLibre — בלי לטעון נתונים מחדש. */
(function () {
  const cfg = window.CONFIG;
  const state = {
    year: 200,
    periods: new Set(cfg.periods.map((p) => p.name_he)),
    playing: false,
    timer: null,
    tenures: [],
  };

  // תוויות בעברית/ערבית דורשות תוסף RTL (בגרסאות MapLibre שלפני 6.9)
  try {
    if (maplibregl.getRTLTextPluginStatus?.() === "unavailable") {
      maplibregl.setRTLTextPlugin(
        "https://cdn.jsdelivr.net/npm/@mapbox/mapbox-gl-rtl-text@0.2.3/dist/mapbox-gl-rtl-text.js",
        null,
        false // טעינה מיידית: בטעינה עצלה התוויות נוצרות לפני שהתוסף מגיע והאותיות מתהפכות
      );
    }
  } catch (e) { /* בלי התוסף המפה עדיין עובדת, רק סדר האותיות בתוויות עלול להתהפך */ }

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
    map.setFilter("transitions", ["all",
      ["<=", ["get", "from_year_start_ce"], state.year],
      [">=", ["get", "to_year_end_ce"], state.year],
      periodFilter(),
    ]);
    renderActiveList();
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
      return `<li data-lon="${f.geometry.coordinates[0]}" data-lat="${f.geometry.coordinates[1]}">
        <span class="dot" style="background:${color}"></span>
        <b>${p.name_he}</b> · ${p.role_he} · ${p.place_he}
        <span class="years">${p.year_start_ce}–${p.year_end_ce}</span></li>`;
    }).join("");
    document.querySelectorAll("#active-list li").forEach((li) => {
      li.addEventListener("click", () =>
        map.flyTo({ center: [+li.dataset.lon, +li.dataset.lat], zoom: 7 }));
    });
  }

  map.on("load", async () => {
    const tenures = await (await fetch(cfg.data.tenures)).json();
    state.tenures = tenures.features;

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
        .setHTML(`<div dir="rtl"><b>${p.name_he}</b><br>
          ${p.period_he} · ${p.role_he}<br>${p.place_he}, ${p.year_start_ce}–${p.year_end_ce}<br>
          <small>${p.notes || ""}</small><br>
          <small>מקור: אגרת רב שרירא, פסקה ${p.source_paragraph}</small></div>`)
        .addTo(map);
    });
    map.on("click", "places", (e) => {
      const p = e.features[0].properties;
      new maplibregl.Popup({ offset: 10 })
        .setLngLat(e.lngLat)
        .setHTML(`<div dir="rtl"><b>${p.name_he}</b> (${p.name_en})<br>
          ${p.modern_name}<br><small>${p.identification_note}</small></div>`)
        .addTo(map);
    });
    for (const layer of ["tenures", "places"]) {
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
    `<label><input type="checkbox" value="${p.name_he}" checked />
      <span class="dot" style="background:${p.color}"></span>${p.name_he}</label>`).join("");
  periodsEl.addEventListener("change", (e) => {
    e.target.checked ? state.periods.add(e.target.value)
                     : state.periods.delete(e.target.value);
    applyFilters();
  });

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
