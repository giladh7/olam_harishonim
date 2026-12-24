// Data layer: Rishonim simulation dataset. Parses the unapproved
// candidate list and the simulation center list into normalized
// domain objects. This feeds only the separate simulation page; the
// live map and graph never load it (see
// tests/rishonim-candidates.test.js).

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
      name: row.name_he,
      centerId,
      start: years.start,
      end: years.end,
      teachers: splitNames(row.teachers),
      works: row.works,
      source: row.source,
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
