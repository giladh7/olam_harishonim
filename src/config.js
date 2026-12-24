// Presentation configuration: the single place for every tunable
// front-end setting. To change how the site looks or what it shows by
// default, edit this file only — main.js reads everything from here.
//
// What does NOT belong here:
// - data file locations and raw schemas (src/data/ owns those),
// - period-group membership (src/data/groups.js),
// - Hebrew UI text (src/ui/strings.js).

export const CONFIG = {
  // --- Map ---
  // Basemap: OpenFreeMap Positron, free and no API key. Its quiet
  // roads and labels are recolored at load into a warm historical
  // style (sand land, soft blue sea, shaded relief from the style's
  // own Natural Earth raster source), so the map reads like a
  // printed historical atlas rather than a modern street map.
  style: "https://tiles.openfreemap.org/styles/positron",
  basemapColors: {
    land: "#ece0c4", // warm sand
    water: "#a8c8dd", // soft sea blue
    waterway: "#9dbfd4",
    green: "#cfd8b4", // pale olive for parks and woods
    boundaryOpacity: 0.22, // modern borders stay faint
    labelOpacity: 0.55, // basemap labels stay in the background
    labelHalo: "rgba(246,238,220,0.8)",
    reliefOpacity: ["interpolate", ["linear"], ["zoom"],
      3, 0.8, 5.2, 0.62, 7, 0.35, 8.5, 0.12],
  },
  center: [40.5, 33.2], // between the Land of Israel and Babylonia
  zoom: 5.2,
  // The whole world stays reachable by pan and zoom, on phone and
  // desktop: no region frame, no panning limits, zoom out to the
  // full world and world copies while panning across the seam.
  // The map only opens between the Land of Israel and Babylonia;
  // sages from other parts of the world are planned.
  minZoom: 0,
  maxZoom: 22,
  renderWorldCopies: true,

  // --- Period-group colors (the side legend and the map points) ---
  groupColors: {
    tannaim: "#a06a1f",
    amoraim: "#2f5d7a",
    "savoraim-geonim": "#8a4a63",
    rishonim: "#8a4a2b",
  },
  fallbackGroupColor: "#666666",

  // --- Timeline ---
  yearMin: -60,
  yearMax: 1492, // through the Rishonim candidate layer
  // The slider drags a window of this many years, not a single year.
  // The slider value is the window start.
  windowSizeYears: 100,
  defaultWindowStart: 150,
  playStepYears: 5, // window years per autoplay tick
  playIntervalMs: 120,

  // --- Search and selection ---
  searchMaxResults: 8,
  selectedZoom: 7,
  // One marker per place with active sages, never one circle per sage:
  // dozens of sages share a single place point and would stack into an
  // unreadable blob. The marker is clean, with no number on it; its
  // radius grows in three quiet steps with the active count. Clicks within sageHitRadius pixels of
  // the center select the sages, clicks out to placeHitRadius select
  // the place. The place ring is an invisible hit area only; it shows
  // on hover and selection, never as a permanent circle.
  clusterRadiusSingle: 4,
  clusterRadiusFew: 5, // 2-5 active sages
  clusterRadiusMany: 6.5, // 6 or more active sages
  placeRingRadius: 10,
  sageHitRadius: 13,
  placeHitRadius: 22,
  // One city click shows the city sages of the selected window;
  // a second click on the same city within this delay opens the
  // full city details instead of zooming. The window is generous
  // for phone double taps, and the sages list also carries an
  // explicit city-details button as a reliable fallback.
  // Elsewhere on the map, double-click zoom keeps working.
  cityDoubleClickMs: 600,
  // Pointer movement allowed between press and release for a city
  // click. MapLibre suppresses its own click event after 3px of
  // movement, which silently ate desktop double clicks on small
  // markers; the manual pointer handling uses this wider tolerance.
  cityClickMoveTolerancePx: 10,
  // After the sages list opens, a further click on the same city
  // within this grace still counts as the double click.
  cityDetailsGraceMs: 2500,
  // The click/click/dblclick sequence can report the same double
  // click twice; repeats inside this window are ignored.
  cityDetailsDedupeMs: 900,
  // Place labels: at low zoom only places with active sages are
  // labeled (collision thinning by active count); from this zoom all
  // place labels and the small inactive place dots appear.
  placeLabelAllZoom: 7,
  // Babylonian places sit almost on top of each other (Pumbedita,
  // Nehardea, Piruz Shapur and their neighbors within a few
  // kilometers). At close zoom their labels fan out to fixed sides
  // instead of colliding into one unreadable stack.
  placeLabelOffsets: {
    place_pumbedita: [0.9, -0.4],
    place_nehardea: [-0.9, -0.6],
    "place_piruz-shapur": [-1.0, 0.7],
    place_rov: [0.2, -1.2],
    "place_bei-chatim": [1.0, 0.6],
    place_amotzia: [0.9, 0.9],
    place_shilhi: [0.9, -0.9],
    place_baghdad: [0.9, -0.5],
    place_mahoza: [0.9, 0.7],
    "place_sura-mata-mehasia": [0, 0.8],
    place_neresh: [0.9, 0.5],
  },
  // --- Mesopotamia geography layer ---
  // The Euphrates and Tigris drawn over the territories and under
  // the cities, with their Hebrew names along the course, and the
  // ancient region names quiet inside the land between the rivers.
  // Region names fade at close zoom, like the polity names.
  riverColor: "#5d8fb0",
  riverWidth: ["interpolate", ["linear"], ["zoom"], 4.5, 1.1, 6, 1.8, 8, 3],
  riverOpacity: 0.75,
  riverLabelSize: ["interpolate", ["linear"], ["zoom"], 4.5, 11, 6.5, 14],
  regionLabelSize: ["interpolate", ["linear"], ["zoom"], 4.5, 13, 6, 17],
  regionLabelOpacity: ["interpolate", ["linear"], ["zoom"],
    6.8, 0.55, 8.5, 0.18],
  regionLabelColor: "#5a4632",

  // --- Schematic territory layer ---
  // Deep muted semi-transparent fills, like a printed historical
  // atlas, under every other layer so cities and sages stay
  // readable. The polity name sits large and quiet inside its
  // territory at low zoom and fades as the reader zooms in; a tiny
  // anchor dot remains, and the hit area stays comfortable for
  // phone taps. Dark lettering with a strong pale halo keeps
  // names readable over the deeper fills.
  polityFillOpacity: 0.36,
  polityOutlineOpacity: 0.55,
  polityMarkerRadius: 2.5,
  polityHitRadius: 16,
  polityLabelSize: ["interpolate", ["linear"], ["zoom"],
    3.5, 12, 5.2, 18, 7, 16],
  polityLabelOpacity: ["interpolate", ["linear"], ["zoom"],
    6.5, 0.82, 8.5, 0.25],
  polityLabelColor: "#171512",
  polityLabelHalo: "rgba(255,250,235,0.8)",
  placeLabelColor: "#211a12",
  placeLabelHalo: "rgba(255,250,235,0.95)",

  // --- Graph page defaults ---
  graph: {
    layout: "dag", // clean DAG, one period open
    showSuccessorEdges: false, // next-in-list edges off by default
    showTransmissionEdges: false, // transmission (shmuot) edges off by default
    showColleagueEdges: false, // colleague (chavruta) edges off by default
    showLabels: true, // sage names in the older layouts
    yearMax: 1040,
  },

  // --- Rishonim candidate layer ---
  // Core candidates under source review, integrated into the live
  // map as the Rishonim period group. The old simulation page now
  // redirects to the integrated map; these bounds document the layer.
  simulation: {
    yearMin: 1038,
    yearMax: 1492,
    defaultYear: 1150,
    sampleYears: [1050, 1150, 1250, 1350, 1450],
    center: [18, 38], // Mediterranean world, Spain to Babylonia
    zoom: 3.4,
    markerColor: "#8a4a2b",
    markerStroke: "#fff8ea",
    linkColor: "#2f5d7a",
  },

  // --- Defaults ---
  // Initial state of everything the settings section can change.
  // The settings UI starts from these values; changing a default here
  // changes the site for every visitor.
  defaults: {
    showPlaceLabels: true, // place names on the map
    showTransitionArcs: false, // arcs between successive centers
    showPolities: true, // schematic ruling territories for the window start year
    // Period groups shown on the map (ids from src/data/groups.js).
    periodGroups: ["tannaim", "amoraim", "savoraim-geonim", "rishonim"],
    activeListOpen: false, // active-sages list starts collapsed
  },
};
