// Presentation config: basemap, viewport, period colors, timeline range.
// Period labels and data file locations are not presentation concerns; they
// come from the data layer (src/data/). Colors are keyed by period id.

export const CONFIG = {
  // Basemap: OpenFreeMap, free and no API key. Other styles: liberty / bright.
  style: "https://tiles.openfreemap.org/styles/positron",
  center: [40.5, 33.2], // between the Land of Israel and Babylonia
  zoom: 5.2,
  periodColors: {
    period_01: "#b7791f",
    period_02: "#2e7d6b",
    period_03: "#315f9e",
    period_04: "#7a5aa6",
    period_05: "#8a4b2a",
    period_06: "#1f7a8c",
    period_07: "#a03d63",
  },
  fallbackPeriodColor: "#666666",
  yearMin: -60,
  yearMax: 1038,
  playStepYears: 4, // years per autoplay tick
  playIntervalMs: 120,
};
