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
  // Basemap: OpenFreeMap, free and no API key. Other styles: liberty / bright.
  style: "https://tiles.openfreemap.org/styles/positron",
  center: [40.5, 33.2], // between the Land of Israel and Babylonia
  zoom: 5.2,

  // --- Period-group colors (the side legend and the map points) ---
  groupColors: {
    tannaim: "#b7791f",
    amoraim: "#315f9e",
    "savoraim-geonim": "#a03d63",
  },
  fallbackGroupColor: "#666666",

  // --- Timeline ---
  yearMin: -60,
  yearMax: 1038,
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
  // unreadable blob. The marker carries the active count; its radius
  // grows in three quiet steps. Clicks within sageHitRadius pixels of
  // the center select the sages, clicks out to placeHitRadius select
  // the place. The place ring is an invisible hit area only; it shows
  // on hover and selection, never as a permanent circle.
  clusterRadiusSingle: 5,
  clusterRadiusFew: 6.5, // 2-5 active sages
  clusterRadiusMany: 8, // 6 or more active sages
  placeRingRadius: 10,
  sageHitRadius: 9,
  placeHitRadius: 15,
  // Place labels: at low zoom only places with active sages are
  // labeled (collision thinning by active count); from this zoom all
  // place labels and the small inactive place dots appear.
  placeLabelAllZoom: 7,

  // --- Schematic territory layer ---
  // Soft fills under every other layer, so cities and sages stay
  // readable. One small quiet dot per polity opens its card; the hit
  // area stays comfortable for phone taps.
  polityFillOpacity: 0.12,
  polityOutlineOpacity: 0.35,
  polityMarkerRadius: 3.5,
  polityHitRadius: 14,

  // --- Graph page defaults ---
  graph: {
    layout: "dag", // clean DAG, one period open
    showSuccessorEdges: false, // next-in-list edges off by default
    showTransmissionEdges: false, // transmission (shmuot) edges off by default
    showColleagueEdges: false, // colleague (chavruta) edges off by default
    showLabels: true, // sage names in the older layouts
    yearMax: 1040,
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
    periodGroups: ["tannaim", "amoraim", "savoraim-geonim"],
    activeListOpen: false, // active-sages list starts collapsed
  },
};
