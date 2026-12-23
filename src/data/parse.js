// Data layer: parsers from raw data files to normalized domain objects.
//
// This module is the only place that knows the raw schemas (snake_case
// field names, GeoJSON properties, CSV columns). Everything it returns uses
// English camelCase field names, so a raw schema change is absorbed here
// and stays invisible to the presentation layer. Hebrew text appears only
// as data values (names, labels, notes), never as code.
//
// No DOM, no window, no MapLibre: pure functions, testable under Node.

import { groupIdForPeriod } from "./groups.js?v=6";

function requireFeatures(geojson, label) {
  if (!geojson || !Array.isArray(geojson.features)) {
    throw new Error(`${label}: expected a GeoJSON FeatureCollection`);
  }
  return geojson.features;
}

function periodIdFor(periodsByLabel, labelHe, context) {
  const period = periodsByLabel.get(labelHe);
  if (!period) {
    throw new Error(`${context}: unknown period label ${JSON.stringify(labelHe)}`);
  }
  return period.id;
}

export function parsePeriodsCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, "").trim().split(/\r?\n/);
  const header = lines[0].split(",");
  const col = Object.fromEntries(header.map((name, i) => [name, i]));
  return lines.slice(1).filter(Boolean).map((line) => {
    const cells = line.split(",");
    return {
      id: cells[col.period_id],
      nameHe: cells[col.name_he],
      nameEn: cells[col.name_en],
      sortOrder: Number(cells[col.sort_order]),
      startYear: Number(cells[col.year_start_ce]),
      endYear: Number(cells[col.year_end_ce]),
      colorHex: cells[col.color_hex],
      tenureCount: Number(cells[col.tenure_count]),
    };
  }).sort((a, b) => a.sortOrder - b.sortOrder);
}

export function parsePlaces(geojson) {
  return requireFeatures(geojson, "places").map((feature) => {
    const p = feature.properties;
    return {
      id: p.place_id,
      nameHe: p.name_he,
      nameEn: p.name_en,
      regionHe: p.region_he,
      modernName: p.modern_name,
      identificationNote: p.identification_note,
      locationConfidence: p.location_confidence,
      tenureCount: p.tenure_count,
      coordinates: feature.geometry.coordinates,
    };
  });
}

export function parseTenures(geojson, periods) {
  const periodsByLabel = new Map(periods.map((period) => [period.nameHe, period]));
  return requireFeatures(geojson, "tenures").map((feature) => {
    const p = feature.properties;
    return {
      id: p.tenure_id,
      personId: p.person_id,
      nameHe: p.name_he,
      nameEn: p.name_en,
      periodId: periodIdFor(periodsByLabel, p.period_he, p.tenure_id),
      groupId: groupIdForPeriod(
        periodIdFor(periodsByLabel, p.period_he, p.tenure_id), p.year_mid_ce),
      periodLabelHe: p.period_he,
      generationOrder: p.generation_order,
      roleHe: p.role_he,
      placeId: p.place_id,
      placeLabelHe: p.place_he,
      placeLabelEn: p.place_en,
      regionHe: p.region_he,
      startYear: p.year_start_ce,
      endYear: p.year_end_ce,
      midYear: p.year_mid_ce,
      dateConfidence: p.date_confidence,
      locationConfidence: p.location_confidence,
      yearsSource: p.years_source,
      teacherOrPredecessorName: p.teacher_or_predecessor_name,
      successorName: p.successor_name,
      notes: p.notes,
      sourceParagraph: p.source_paragraph,
      coordinates: feature.geometry.coordinates,
    };
  });
}

export function parseTransitions(geojson, periods) {
  const periodsByLabel = new Map(periods.map((period) => [period.nameHe, period]));
  return requireFeatures(geojson, "transitions").map((feature) => {
    const p = feature.properties;
    return {
      id: p.transition_id,
      relationshipId: p.relationship_id,
      fromPersonId: p.from_person_id,
      toPersonId: p.to_person_id,
      fromNameHe: p.from_name_he,
      toNameHe: p.to_name_he,
      periodId: periodIdFor(periodsByLabel, p.period_he, p.transition_id),
      groupId: groupIdForPeriod(
        periodIdFor(periodsByLabel, p.period_he, p.transition_id),
        (p.from_year_start_ce + p.to_year_end_ce) / 2),
      periodLabelHe: p.period_he,
      fromPlaceId: p.from_place_id,
      toPlaceId: p.to_place_id,
      fromPlaceLabelHe: p.from_place_he,
      toPlaceLabelHe: p.to_place_he,
      fromStartYear: p.from_year_start_ce,
      fromEndYear: p.from_year_end_ce,
      toStartYear: p.to_year_start_ce,
      toEndYear: p.to_year_end_ce,
      sourceParagraph: p.source_paragraph,
      coordinates: feature.geometry.coordinates,
    };
  });
}

// cityImages maps an illustration file stem to an embedded data URI
// (data/city-images.js). Resolving it here keeps asset plumbing out of the
// presentation layer.
export function parseCities(citiesJson, cityImages = {}) {
  const cities = {};
  for (const [placeId, c] of Object.entries(citiesJson ?? {})) {
    const paths = c.illustration == null ? []
      : Array.isArray(c.illustration) ? c.illustration : [c.illustration];
    const captions = Array.isArray(c.illustration_caption_he)
      ? c.illustration_caption_he : [c.illustration_caption_he || ""];
    cities[placeId] = {
      placeId,
      nameHe: c.name_he,
      periodLabelHe: c.period_label || "",
      jewishPresenceHe: c.jewish_presence || "",
      torahCenterYearsHe: c.torah_center_years || "",
      summaryHe: c.summary_he || "",
      keyFactsHe: c.key_facts || [],
      confidence: c.confidence || "",
      uncertaintyNoteHe: c.uncertainty_note || "",
      illustrations: paths.map((path, i) => ({
        path,
        src: cityImages[illustrationStem(path)] || path,
        captionHe: captions[i] || "",
      })),
      sources: c.sources || [],
    };
  }
  return cities;
}

export function parseDataset(raw) {
  const periods = parsePeriodsCsv(raw.periodsCsv);
  return {
    periods,
    places: parsePlaces(raw.places),
    tenures: parseTenures(raw.tenures, periods),
    transitions: parseTransitions(raw.transitions, periods),
    cities: parseCities(raw.cities, raw.cityImages),
  };
}

function illustrationStem(path) {
  return path.split("/").pop().replace(/\.[^.]+$/, "");
}

// The illustrations ship as a JS file assigning an object of data URIs
// (data/city-images.js, ~3MB). It is loaded lazily, only when a city card
// first opens, so it stays out of the initial page weight. Parsing the
// assignment as JSON avoids evaluating it as code.
export function parseCityImagesScript(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("city images: no object found");
  return JSON.parse(text.slice(start, end + 1));
}

// Returns a copy of the parsed cities with illustration sources resolved
// through a lazily loaded image map.
export function resolveCityImages(cities, cityImages) {
  const resolved = {};
  for (const [placeId, city] of Object.entries(cities)) {
    resolved[placeId] = {
      ...city,
      illustrations: city.illustrations.map((image) => ({
        ...image,
        src: cityImages[illustrationStem(image.path)] || image.src,
      })),
    };
  }
  return resolved;
}
