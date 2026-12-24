// Data layer: parsers from raw data files to normalized domain objects.
//
// This module is the only place that knows the raw schemas (snake_case
// field names, GeoJSON properties, CSV columns). Everything it returns uses
// English camelCase field names, so a raw schema change is absorbed here
// and stays invisible to the presentation layer. Hebrew text appears only
// as data values (names, labels, notes), never as code.
//
// No DOM, no window, no MapLibre: pure functions, testable under Node.

import { groupIdForPeriod } from "./groups.js?v=34";
import { parseRishonimLayer } from "./rishonim.js?v=34";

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
      slug: p.slug || "",
      nameHe: p.name_he,
      nameEn: p.name_en,
      periodId: periodIdFor(periodsByLabel, p.period_he, p.tenure_id),
      groupId: groupIdForPeriod(
        periodIdFor(periodsByLabel, p.period_he, p.tenure_id),
        p.year_mid_ce ?? ((p.placement_year_start_ce + p.placement_year_end_ce) / 2)),
      periodLabelHe: p.period_he,
      generationOrder: p.generation_order,
      roleHe: p.role_he,
      placeId: p.place_id,
      placeLabelHe: p.place_he,
      placeLabelEn: p.place_en,
      regionHe: p.region_he,
      startYear: p.year_start_ce ?? null,
      endYear: p.year_end_ce ?? null,
      midYear: p.year_mid_ce ?? null,
      placementStartYear: p.placement_year_start_ce ?? p.year_start_ce ?? null,
      placementEndYear: p.placement_year_end_ce ?? p.year_end_ce ?? null,
      dateConfidence: p.date_confidence,
      locationConfidence: p.location_confidence,
      yearsSource: p.years_source,
      teacherOrPredecessorName: p.teacher_or_predecessor_name,
      successorName: p.successor_name,
      notes: p.notes,
      yeshivaHe: p.yeshiva_he || "",
      yeshivaConfidence: p.yeshiva_confidence || "",
      generationBand: p.generation_band,
      sourceParagraph: p.source_paragraph,
      sourceParagraphHe: p.source_paragraph_he || "",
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

// cityImages maps an illustration file stem to an embedded data URI.
// Resolving it here keeps asset plumbing out of the presentation layer.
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

// Schematic ruling polities between the Land of Israel and Babylonia,
// by era. Polygons are deliberately coarse orientation shapes, not
// surveyed borders; the note travels with the data so the UI can say so.
// Each polity carries one or more polygons (mainland plus islands
// such as Cyprus; each polygon is an exterior ring plus any holes
// for enclaves and gulfs), clipped to the coastline so no fill
// covers the sea and coastal borders coincide with the coastline.
export function parsePolities(raw) {
  if (!raw || !Array.isArray(raw.eras)) return { noteHe: "", sourceHe: "", eras: [] };
  return {
    noteHe: raw.note_he || "",
    sourceHe: raw.source_he || "",
    eras: raw.eras.map((era) => ({
      startYear: era.start_year,
      endYear: era.end_year,
      polities: (era.polities || []).map((polity) => ({
        id: polity.id,
        nameHe: polity.name_he,
        labelHe: polity.label_he || polity.name_he,
        capitalHe: polity.capital_he,
        yearsHe: polity.years_he,
        summaryHe: polity.summary_he,
        color: polity.color,
        marker: polity.marker,
        polygons: (raw.geometries || {})[polity.geometry] || [],
      })),
    })).sort((a, b) => a.startYear - b.startYear),
  };
}

// Mesopotamia geography: the Euphrates and Tigris courses and the
// ancient region names between them. River lines follow the modern
// courses approximately; the ancient courses shifted over time,
// especially in the Babylonian plain, and the note says so.
export function parseGeography(raw) {
  if (!raw || !Array.isArray(raw.rivers)) return { noteHe: "", rivers: [], regions: [] };
  return {
    noteHe: raw.note_he || "",
    rivers: raw.rivers.map((river) => ({
      id: river.id, nameHe: river.name_he, line: river.line,
    })),
    regions: (raw.regions || []).map((region) => ({
      id: region.id, nameHe: region.name_he, marker: region.marker,
    })),
  };
}

export function parseDataset(raw) {
  const periods = parsePeriodsCsv(raw.periodsCsv);
  const places = parsePlaces(raw.places);
  const tenures = parseTenures(raw.tenures, periods);
  const cities = parseCities(raw.cities, raw.cityImages);
  // Rishonim core candidates, integrated as period_08 tenures on
  // their centers across the world. Optional raw input: without it
  // the earlier dataset parses exactly as before.
  if (Array.isArray(raw.rishonimCandidates)
      && Array.isArray(raw.rishonimCenters)) {
    const period = periods.find((candidate) => candidate.id === "period_08");
    const layer = parseRishonimLayer(
      raw.rishonimCandidates, raw.rishonimCenters, period?.nameHe || "");
    places.push(...layer.places);
    tenures.push(...layer.tenures);
    Object.assign(cities, layer.cities);
  }
  return {
    periods,
    places,
    tenures,
    transitions: parseTransitions(raw.transitions, periods),
    cities,
    polities: parsePolities(raw.polities),
    geography: parseGeography(raw.geography),
  };
}

function illustrationStem(path) {
  return path.split("/").pop().replace(/\.[^.]+$/, "");
}

// Parses a script assigning an object of illustration data URIs.
// Parsing the assignment as JSON avoids evaluating it as code.
export function parseCityImagesScript(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) throw new Error("city images: no object found");
  return JSON.parse(text.slice(start, end + 1));
}

// One illustration per file (data/city-images/<stem>.js), assigning a
// single data URI. Loaded only when that city card opens, so opening one
// city never downloads the other illustrations.
export function parseCityImageScript(text) {
  const match = String(text).match(/"(data:image\/[^"]+)"/);
  if (!match) throw new Error("city image: no data URI found");
  return match[1];
}

export function illustrationStems(city) {
  return city.illustrations.map((image) => illustrationStem(image.path));
}

// Graph data (data/graph.json): nodes, teacher/successor edges, periods.
// Normalized to the same English camelCase domain shape as the map data.
export function parseGraph(raw) {
  if (!raw || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) {
    throw new Error("graph: expected nodes and edges arrays");
  }
  return {
    nodes: raw.nodes.map((n) => ({
      id: n.id,
      slug: n.slug || "",
      nameHe: n.name,
      periodId: n.period_id,
      periodLabelHe: n.period,
      periodOrder: n.period_order,
      color: n.color,
      placeHe: n.place,
      placeId: n.place_id,
      roleHe: n.role,
      startYear: n.year_start ?? null,
      endYear: n.year_end ?? null,
      midYear: n.year_mid ?? null,
      placementStartYear: n.placement_year_start ?? n.year_start ?? null,
      placementEndYear: n.placement_year_end ?? n.year_end ?? null,
      generationOrder: n.generation_order,
      dateConfidence: n.date_confidence,
      yeshivaHe: n.yeshiva || "",
      yeshivaConfidence: n.yeshiva_confidence || "",
      generationBand: n.generation_band,
      sourceParagraph: n.source_paragraph,
      sourceParagraphHe: n.source_paragraph_he || "",
      notes: n.notes || "",
      degree: n.degree,
    })),
    edges: raw.edges.map((e) => ({
      fromId: e.from,
      toId: e.to,
      type: e.type,
      sourceParagraph: e.source_paragraph,
      basis: e.basis || "",
      source: e.source || "",
      sourceRef: e.source_ref || "",
    })),
    periods: (raw.periods || []).map((p) => ({
      id: p.id,
      nameHe: p.name,
      order: p.order,
      color: p.color,
    })).sort((a, b) => a.order - b.order),
  };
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
