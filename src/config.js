// Presentation config: basemap, viewport, period-group colors, timeline.
// Period-group membership and data file locations are not presentation
// concerns; they come from the data layer (src/data/). Group labels are UI
// strings (src/ui/strings.js). Colors are keyed by period-group id.

export const CONFIG = {
  // Basemap: OpenFreeMap, free and no API key. Other styles: liberty / bright.
  style: "https://tiles.openfreemap.org/styles/positron",
  center: [40.5, 33.2], // between the Land of Israel and Babylonia
  zoom: 5.2,
  groupColors: {
    tannaim: "#b7791f",
    amoraim: "#315f9e",
    "savoraim-geonim": "#a03d63",
  },
  fallbackGroupColor: "#666666",
  yearMin: -60,
  yearMax: 1038,
  // The timeline slider drags a window of this many years, not a single
  // year. The slider value is the window start.
  windowSizeYears: 100,
  defaultWindowStart: 150,
  playStepYears: 5, // window years per autoplay tick
  playIntervalMs: 120,
};
