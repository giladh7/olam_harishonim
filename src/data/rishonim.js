// Data layer: Rishonim candidate dataset. Parses the candidate list
// (under source review, not an approved edition) and the center list
// into normalized domain objects. The core candidates are integrated
// into the live map as the Rishonim period group, clearly marked as
// candidates; the graph does not load them yet.

const CORE_FITS = new Set([
  "core", "core-shared", "core-early", "pre-bridge/core-early",
]);

// The Hebrew fit label and century word are matched by code points
// so this file stays English-only under AGENTS.md rule 1.
function isCoreFit(fit) {
  return CORE_FITS.has(fit) || fit.includes("\u05d7\u05d5\u05dc\u05d9\u05d4");
}

function firstYear(text) {
  const match = String(text ?? "").match(/\b(8\d\d|9\d\d|1[0-5]\d\d)\b/);
  return match ? Number(match[1]) : null;
}

// A floruit may be a range, a single year, or a century phrase in
// Hebrew or English. Century phrases map to the century middle with
// a wide activity span; the simulation marks years as approximate.
function floruitYears(text) {
  const value = String(text ?? "");
  const range = value.match(/\b(8\d\d|9\d\d|1[0-5]\d\d)\s*[-–]\s*(8\d\d|9\d\d|1[0-5]\d\d)\b/);
  if (range) return { start: Number(range[1]), end: Number(range[2]) };
  const century = value.match(/\u05de\u05d0\u05d4\s*(1[0-5]|\d{1,2})/) || value.match(/\b(1[0-5])(?:st|nd|rd|th)\s*c/);
  if (century) {
    const mid = (Number(century[1]) - 1) * 100 + 50;
    return { start: mid - 35, end: mid + 35 };
  }
  const year = firstYear(value);
  return year ? { start: year - 20, end: year + 20 } : null;
}

export function activityYears(row) {
  const birth = firstYear(row.birth_year);
  const death = firstYear(row.death_year);
  if (birth && death) return { start: birth + 15, end: death };
  if (death) return { start: death - 65, end: death };
  const floruit = floruitYears(row.floruit);
  if (floruit) return floruit;
  if (birth) return { start: birth + 15, end: birth + 80 };
  return null;
}

function splitNames(text) {
  return String(text ?? "")
    .split(/[;,]/)
    .map((part) => part.replace(/\([^)]*\)/g, "").trim())
    .filter(Boolean);
}

export function parseRishonimSimulation(candidates, centers) {
  const aliasToCenter = new Map();
  for (const center of centers) {
    for (const alias of center.aliases) aliasToCenter.set(alias, center.id);
  }
  const centerById = new Map(centers.map((center) => [center.id, {
    id: center.id,
    name: center.name_he,
    lon: center.lon,
    lat: center.lat,
  }]));

  const sages = [];
  for (const [index, row] of candidates.entries()) {
    if (!isCoreFit(row.fit)) continue;
    const years = activityYears(row);
    if (!years || years.end < 1038 || years.start > 1492) continue;
    const placeNames = [...splitNames(row.places), ...splitNames(row.beit_midrash)];
    let centerId = null;
    for (const placeName of placeNames) {
      const cleaned = placeName.replace(/\?$/, "").trim();
      if (aliasToCenter.has(cleaned)) { centerId = aliasToCenter.get(cleaned); break; }
    }
    if (!centerId) continue;
    sages.push({
      id: `sim-${index}`,
      index,
      name: row.name_he,
      nameLatin: row.name_latin,
      centerId,
      start: years.start,
      end: years.end,
      birthYear: firstYear(row.birth_year),
      deathYear: firstYear(row.death_year),
      floruit: row.floruit,
      teachers: splitNames(row.teachers),
      students: splitNames(row.students),
      works: row.works,
      source: row.source,
      sourceUrl: row.source_url,
      confidenceIdentity: row.confidence_identity,
      confidenceYears: row.confidence_years,
      confidencePlace: row.confidence_place,
      notes: row.notes,
      region: row.region,
      beitMidrash: row.beit_midrash,
    });
  }

  const links = [];
  for (const sage of sages) {
    for (const teacherName of sage.teachers) {
      const teacher = sages.find((other) =>
        other.id !== sage.id &&
        (other.name === teacherName ||
          teacherName.includes(other.name) ||
          other.name.includes(teacherName)));
      if (teacher && teacher.centerId !== sage.centerId) {
        links.push({ fromId: teacher.id, toId: sage.id });
      }
    }
  }

  return { centers: [...centerById.values()], sages, links };
}

export function simulationAtYear(dataset, year) {
  const active = dataset.sages.filter((sage) => sage.start <= year && year <= sage.end);
  const byCenter = new Map();
  for (const sage of active) {
    if (!byCenter.has(sage.centerId)) byCenter.set(sage.centerId, []);
    byCenter.get(sage.centerId).push(sage);
  }
  const activeIds = new Set(active.map((sage) => sage.id));
  const links = dataset.links.filter((link) => activeIds.has(link.toId));
  return { active, byCenter, links };
}

function slugifyLatin(text) {
  const slug = String(text ?? "")
    .replace(/\([^)]*\)/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "sage";
}

// Integrated map layer: core candidates as ordinary tenures on
// ordinary places, so search, clusters, city clicks, the active
// list, and deep links work exactly as for the earlier periods.
// Display years are the sourced birth/death years only (null when
// the source gives none); the estimated activity span is used only
// for window placement, never presented as sourced years. Every
// tenure is flagged candidate so the UI can mark the layer as
// under source review.
export function parseRishonimLayer(candidates, centers, periodLabelHe) {
  const dataset = parseRishonimSimulation(candidates, centers);
  const usedCenterIds = new Set(dataset.sages.map((sage) => sage.centerId));
  const centerById = new Map(dataset.centers.map((c) => [c.id, c]));
  const placeIdOf = (centerId) => `place_rishonim-${centerId}`;

  const places = dataset.centers
    .filter((center) => usedCenterIds.has(center.id))
    .map((center) => ({
      id: placeIdOf(center.id),
      nameHe: center.name,
      nameEn: center.id,
      regionHe: "",
      modernName: "",
      identificationNote: "",
      locationConfidence: "",
      tenureCount: dataset.sages.filter((s) => s.centerId === center.id).length,
      coordinates: [center.lon, center.lat],
      candidate: true,
    }));

  const usedSlugs = new Set();
  const tenures = dataset.sages.map((sage) => {
    const center = centerById.get(sage.centerId);
    let slug = slugifyLatin(sage.nameLatin);
    if (usedSlugs.has(slug)) slug = `${slug}-${sage.index}`;
    usedSlugs.add(slug);
    return {
      id: `rishonim-tenure-${sage.index}`,
      personId: `rishonim-${sage.index}`,
      slug,
      nameHe: sage.name,
      nameEn: sage.nameLatin,
      periodId: "period_08",
      groupId: "rishonim",
      periodLabelHe,
      generationOrder: 10000 + sage.start,
      roleHe: sage.beitMidrash || "",
      placeId: placeIdOf(sage.centerId),
      placeLabelHe: center.name,
      placeLabelEn: center.id,
      regionHe: sage.region || "",
      startYear: sage.birthYear,
      endYear: sage.deathYear,
      midYear: Math.round((sage.start + sage.end) / 2),
      placementStartYear: sage.start,
      placementEndYear: sage.end,
      dateConfidence: sage.confidenceYears,
      locationConfidence: sage.confidencePlace,
      yearsSource: sage.source,
      teacherOrPredecessorName: sage.teachers.join("; "),
      successorName: sage.students.join("; "),
      notes: sage.notes || "",
      yeshivaHe: sage.beitMidrash || "",
      yeshivaConfidence: sage.confidencePlace,
      generationBand: "",
      sourceParagraph: -1,
      sourceParagraphHe: "",
      coordinates: [center.lon, center.lat],
      candidate: true,
      works: sage.works || "",
      source: sage.source,
      sourceUrl: sage.sourceUrl,
    };
  });

  // Minimal city cards for the centers, so double click and search
  // behave as for earlier cities. Sources are the candidate rows'
  // own source URLs at that center; no summary is invented.
  const cities = {};
  for (const place of places) {
    const centerId = place.id.replace("place_rishonim-", "");
    const sources = [...new Set(dataset.sages
      .filter((sage) => sage.centerId === centerId)
      .map((sage) => sage.sourceUrl).filter(Boolean))].slice(0, 5);
    cities[place.id] = {
      placeId: place.id,
      nameHe: place.nameHe,
      periodLabelHe,
      jewishPresenceHe: "",
      torahCenterYearsHe: "",
      summaryHe: "",
      keyFactsHe: [],
      confidence: "",
      uncertaintyNoteHe: "",
      illustrations: [],
      sources,
      candidate: true,
    };
  }

  return { places, tenures, cities, links: dataset.links };
}
