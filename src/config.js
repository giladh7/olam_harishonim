// הגדרות מרכזיות — כאן משנים צבעים, תקופות ומקורות נתונים.
window.CONFIG = {
  // מפת רקע: OpenFreeMap, חינמי ובלי מפתח API. סגנונות נוספים: liberty / bright.
  style: "https://tiles.openfreemap.org/styles/positron",
  center: [40.5, 33.2], // בין ארץ ישראל לבבל
  zoom: 5.2,
  data: {
    places: "data/places.geojson",
    tenures: "data/tenures.geojson",
    transitions: "data/transitions.geojson",
    cities: "data/cities.json",
  },
  // חייב להתאים ל־periods.csv בחבילת הנתונים
  periods: [
    { name_he: "תנאים", color: "#b7791f" },
    { name_he: "אמוראי ארץ ישראל", color: "#2e7d6b" },
    { name_he: "אמוראי בבל", color: "#315f9e" },
    { name_he: "סבוראים", color: "#7a5aa6" },
    { name_he: "ראשי גולה", color: "#8a4b2a" },
    { name_he: "גאוני סורא", color: "#1f7a8c" },
    { name_he: "גאוני פומבדיתא", color: "#a03d63" },
  ],
  yearMin: -60,
  yearMax: 1038,
  playStepYears: 4, // שנים לכל פעימת הפעלה
  playIntervalMs: 120,
};
