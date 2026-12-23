// User-facing Hebrew strings. This is the only file under src/ that may
// contain Hebrew (see AGENTS.md rule 1); everything else is English code
// that references these strings by key.

export const STRINGS = {
  periodGroups: {
    tannaim: "תנאים",
    amoraim: "אמוראים",
    "savoraim-geonim": "סבוראים וגאונים",
  },
  settings: "הגדרות",
  showTransitionArcs: "קשתות מעבר",
  showPlaceLabels: "תוויות מקומות",
  loading: "טוען…",
  closeCityCard: "סגור כרטיס עיר",
  jewishPresence: "אכלוס יהודי",
  torahCenter: "מרכז תורה",
  noIllustration: "אין אילוסטרציה — המקום לא מזוהה בוודאות.",
  sources: "מקורות",
  confidence: {
    high: "ביטחון גבוה",
    medium: "ביטחון בינוני",
    low: "ביטחון נמוך",
  },
};

export function formatYear(year) {
  return year < 0 ? `${-year} לפנה״ס` : `שנת ${year}`;
}

export function formatYearRange(startYear, endYear) {
  const start = startYear < 0 ? `${-startYear} לפנה״ס` : `${startYear}`;
  const end = endYear < 0 ? `${-endYear} לפנה״ס` : `${endYear}`;
  return `${start}–${end}`;
}

export function activeCountLabel(count) {
  return `${count} חכמים פעילים`;
}

export function illustrationAlt(placeNameHe) {
  return `אילוסטרציה של ${placeNameHe}`;
}

export function iggeretSourceLabel(paragraph) {
  return `מקור: אגרת רב שרירא, פסקה ${paragraph}`;
}
