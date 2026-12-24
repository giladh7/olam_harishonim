// User-facing Hebrew strings. This is the only file under src/ that may
// contain Hebrew (see AGENTS.md rule 1); everything else is English code
// that references these strings by key.

export const STRINGS = {
  periodGroups: {
    tannaim: "תנאים",
    amoraim: "אמוראים",
    "savoraim-geonim": "סבוראים וגאונים",
    rishonim: "ראשונים",
  },
  rishonimCandidateNote: "ראשונים: מועמדים בבקרת מקורות, לא גרסה מאושרת",
  rishonimSourceLabel: "מקור",
  rishonimWorksLabel: "חיבורים",
  settings: "הגדרות",
  showTransitionArcs: "קשתות מעבר",
  showPlaceLabels: "תוויות מקומות",
  showPolities: "שלטונות התקופה",
  polityCapital: "בירה",
  doubleClickCityHint: "לחיצה כפולה על העיר לפרטי העיר",
  cityDetailsButton: "פרטי העיר",
  noCitySagesInWindow: "אין חכמים פעילים בעיר בחלון השנים הנבחר",
  polityLegendNote: "גבולות סכמטיים ומקורבים",
  loading: "טוען…",
  closeCityCard: "סגור כרטיס עיר",
  jewishPresence: "אכלוס יהודי",
  torahCenter: "מרכז תורה",
  noIllustration: "אין אילוסטרציה — המקום לא מזוהה בוודאות.",
  sources: "מקורות",
  searchPlaceholder: "חיפוש חכם או עיר…",
  searchLabel: "חיפוש חכם או עיר",
  graphLink: "רשת רב–תלמיד",
  notFromIggeret: "מקור: לא מהאגרת (ראה הערה)",
  confidence: {
    high: "ביטחון גבוה",
    medium: "ביטחון בינוני",
    low: "ביטחון נמוך",
  },
  // Generations graph page (graph.html / src/graph.js). graph.html carries
  // no Hebrew at all; every static label there is filled from these strings.
  graph: {
    title: "השתלשלות הדורות — מפת הדורות",
    heading: "השתלשלות הדורות",
    subtitle: "רב ← תלמיד לפי אגרת רב שרירא גאון · ",
    mapLink: "למפה",
    searchPlaceholder: "חיפוש חכם…",
    searchLabel: "חיפוש חכם",
    advancedToggle: "אפשרויות נוספות",
    periodChipsLabel: "בחירת תקופה",
    layoutHeading: "פריסה",
    layoutDag: "תרשים דורות (DAG)",
    layoutGenerations: "סדר דורות (שורות)",
    layoutSpaced: "מרווחת לפי תקופה",
    layoutGlobal: "ציר זמן גלובלי",
    edgesHeading: "קשרים",
    legendExplicit: "רב מפורש במקור (קו מלא, חץ)",
    legendDerived: "רב/קודם נגזר מסדר רשימה (מקווקו, חץ)",
    legendUndecided: "רב/קודם לא הוברר (קו־נקודה, חץ)",
    legendSuccessor: "הבא ברשימת האגרת (מנוקד, בלי חץ)",
    legendTransmission: "מסירת שמועות / שאלה (לא רב מובהק, קו מנוקד־ארוך, חץ)",
    legendColleague: "חברותא / בני־דור (קו סגול, בלי חץ)",
    legendRival: "יריב מקביל (ישעיה מול דוד בן זכאי)",
    toggleLabels: "שמות כל החכמים (בפריסות הישנות)",
    periodsHeading: "תקופות (בפריסות הישנות)",
    untilYearHeading: "עד שנה",
    noteStrong: "שימו לב:",
    noteBody: " שורות התרשים הן שורות דור והעמודות הן ישיבות, כך שישיבות מקבילות נראות זו לצד זו. קשר רב מפורש במקור (אגרת / רמב״ם / סדר הדורות / מחקר, מראה המקום בנתונים) מצויר בקו מלא עם חץ; קשר נגזר מסדר רשימה במקווקו עם חץ; קשר שלא הוברר בקו־נקודה עם חץ. \"הבא ברשימת האגרת\" (מנוקד, בלי חץ, כבוי כברירת מחדל) הוא הבא ברשימה בלבד, לא בהכרח יורש בתפקיד ולא בהכרח תלמיד.",
    noteControls: "גרירה להזזה, כפתורי +/− או גלגלת/צביטה לזום, \"התאם\" לכל התרשים, לחיצה על חכם לפרטים.",
    graphLabel: "תרשים השתלשלות הדורות",
    zoomLabel: "זום",
    zoomIn: "זום אין",
    zoomInTitle: "זום אין (+)",
    zoomOut: "זום אאוט",
    zoomOutTitle: "זום אאוט (−)",
    zoomFit: "התאם",
    zoomFitLabel: "התאם למסך",
    zoomFitTitle: "התאם למסך (0)",
    allPeriods: "הכול",
    loadError: "שגיאה בטעינת data/graph.json — יש להריץ שרת מקומי (py -m http.server 8000).",
    cardClose: "סגירה",
    cardYeshiva: "ישיבה: ",
    cardYeshivaConfidence: "ביטחון שיוך: ",
    cardParagraph: "פסקה באגרת: ",
    cardNotFromIggeret: "מקור: לא מהאגרת (ראה הערה)",
    cardTeachers: "רב/קודם: ",
    cardStudents: "תלמידים/ממשיכים: ",
    cardColleague: "חברותא / בני־דור: ",
    cardTransmissionFrom: "מסר / שאל מ־: ",
    cardTransmissionTo: "מסרו / שאלו ממנו: ",
    cardRival: "יריב מקביל: ",
    listSeparator: "، ",
    // Bare confidence levels for the sage card (the map uses the fuller
    // STRINGS.confidence labels above).
    confidenceLevel: {
      high: "גבוה",
      medium: "בינוני",
      low: "נמוך",
    },
    // Yeshiva column order in the DAG layout, right to left. These are
    // data values (yeshiva names) used only to order the columns.
    yeshivaOrder: [
      "ירושלים", "יבנה", "אושא", "ציפורי", "טבריה", "לוד", "בני ברק", "קיסריה",
      "נציבין", "גליל (אזור, בלי ישיבה מסוימת)", "נהרדעא", "שלחי", "פומבדיתא",
      "מחוזא", "סורא / מתא מחסיא", "נרש", "בי חתים", "אמוציא", "רוב",
      "פירוז שאבור", "בגדאד", "ראשי הגולה",
    ],
  },
};

export function formatYear(year) {
  return year < 0 ? `${-year} לפנה״ס` : `שנת ${year}`;
}

export function formatYearRange(startYear, endYear) {
  if (startYear == null && endYear == null) return "שנים: לא ידועה";
  if (startYear == null) return `נפטר ${endYear < 0 ? `${-endYear} לפנה״ס` : endYear}`;
  if (endYear == null) return `משנת ${startYear < 0 ? `${-startYear} לפנה״ס` : startYear}`;
  const start = startYear < 0 ? `${-startYear} לפנה״ס` : `${startYear}`;
  const end = endYear < 0 ? `${-endYear} לפנה״ס` : `${endYear}`;
  return `${start}–${end}`;
}

export function polityLegendLabel(year) {
  return year < 0 ? `שלטונות בשנת ${-year} לפנה״ס` : `שלטונות בשנת ${year}`;
}

export function activeCountLabel(count) {
  return `${count} חכמים פעילים`;
}

export function illustrationAlt(placeNameHe) {
  return `אילוסטרציה של ${placeNameHe}`;
}

export function iggeretSourceLabel(paragraphHe) {
  return `מקור: אגרת רב שרירא, פסקה ${paragraphHe}`;
}

export function citySagesLabel(count) {
  return `רבני העיר לדורותיהם (${count})`;
}

export function activeSagesAtPlaceLabel(placeNameHe, count) {
  return `חכמים פעילים ב${placeNameHe} (${count})`;
}
export function citySagesInWindowLabel(placeNameHe, count, startYear, endYear) {
  return `חכמי ${placeNameHe} · ${formatYearRange(startYear, endYear)} (${count})`;
}

// Graph page year label: a plain year number, with a BCE suffix for
// negative years (unlike formatYear above, which prefixes positive years).
export function formatGraphYear(year) {
  if (year == null) return "לא ידועה";
  return year < 0 ? `${-year} לפנה״ס` : `${year}`;
}

// Paragraph number as a Hebrew numeral (gematria): 44 -> מ"ד, 15 -> ט"ו,
// 16 -> ט"ז. Lives here because it is built from Hebrew letters.
export function gematriaLabel(n) {
  n = parseInt(n, 10);
  if (!(n > 0)) return String(n);
  const ones = "אבגדהוזחט", tens = "יכלמנסעפצ";
  const hundreds = { 100: "ק", 200: "ר", 300: "ש", 400: "ת" };
  let out = "";
  while (n >= 400) { out += "ת"; n -= 400; }
  if (n >= 100) { out += hundreds[Math.floor(n / 100) * 100]; n %= 100; }
  if (n === 15) out += "טו";
  else if (n === 16) out += "טז";
  else {
    if (n >= 10) { out += tens[Math.floor(n / 10) - 1]; n %= 10; }
    if (n) out += ones[n - 1];
  }
  return out.length === 1 ? out + "׳" : out.slice(0, -1) + '"' + out.slice(-1);
}

// Rishonim simulation page (rishonim-simulation.html). The page file
// carries no Hebrew; every label is filled from here.
export const SIM_STRINGS = {
  title: "סימולציה — תקופת הראשונים",
  heading: "תקופת הראשונים — סימולציה",
  banner: "סימולציה לבדיקה בלבד · נתוני מועמדים בבקרת מקורות, לא גרסה מאושרת",
  sub: "מרכזי תורה וחכמי ליבה, 1038–1492 · לחיצה על מרכז מציגה את חכמיו בשנה הנבחרת",
  yearLabel: "שנה",
  centersLabel: "מרכזים פעילים",
  sagesLabel: "חכמי ליבה",
  linksLabel: "קשרי רב–תלמיד לדוגמה",
  legendCenter: "מרכז תורה פעיל בשנה הנבחרת",
  legendLink: "קשר רב–תלמיד בין מרכזים (לדוגמה)",
  legendNote: "גודל הסמן גדל בשקט עם מספר החכמים, בלי מספר על הסמן. שנים מקורבות; חכם מוצג משנות פעילותו המשוערות.",
  mapLink: "למפת הדורות",
  loading: "טוען סימולציה…",
  loadError: "שגיאה בטעינת נתוני הסימולציה — יש להריץ שרת מקומי.",
  centerSages: "חכמים במרכז בשנה הנבחרת",
  works: "חיבורים",
  source: "מקור",
};
