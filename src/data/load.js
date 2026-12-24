// Data layer: loading. Fetches the raw files and hands them to the parsers.
// The presentation layer asks for a parsed dataset and never sees raw files.

import { parseDataset, parseGraph, parseCityImageScript } from "./parse.js?v=31";
import { parseRishonimSimulation } from "./rishonim.js?v=31";

export const DATA_URLS = {
  periods: "data/periods.csv",
  places: "data/places.geojson",
  tenures: "data/tenures.geojson",
  transitions: "data/transitions.geojson",
  cities: "data/cities.json",
  polities: "data/polities.json",
  geography: "data/geography.json",
  rishonimCandidates: "data/rishonim-candidates.json",
  rishonimCenters: "data/rishonim-centers.json",
  graph: "data/graph.json",
  cityImage: (stem) => `data/city-images/${stem}.js`,
};

export async function loadDataset({ urls = DATA_URLS, fetchFn = fetch, cityImages = {} } = {}) {
  const [periodsCsv, places, tenures, transitions, cities, polities, geography,
    rishonimCandidates, rishonimCenters] = await Promise.all([
    fetchFn(urls.periods).then((res) => res.text()),
    fetchFn(urls.places).then((res) => res.json()),
    fetchFn(urls.tenures).then((res) => res.json()),
    fetchFn(urls.transitions).then((res) => res.json()),
    // City cards are an enhancement: a failure here must not break the map.
    fetchFn(urls.cities).then((res) => res.json()).catch((error) => {
      console.warn("cities.json failed to load", error);
      return {};
    }),
    // The territory layer is an enhancement too: never break the map.
    fetchFn(urls.polities).then((res) => res.json()).catch((error) => {
      console.warn("polities.json failed to load", error);
      return { eras: [] };
    }),
    // Rivers and region names are an enhancement too.
    fetchFn(urls.geography).then((res) => res.json()).catch((error) => {
      console.warn("geography.json failed to load", error);
      return { rivers: [] };
    }),
    // The Rishonim candidate layer is an enhancement too: if it
    // fails, the earlier map still loads exactly as before.
    fetchFn(urls.rishonimCandidates).then((res) => res.json()).catch((error) => {
      console.warn("rishonim candidates failed to load", error);
      return null;
    }),
    fetchFn(urls.rishonimCenters).then((res) => res.json()).catch((error) => {
      console.warn("rishonim centers failed to load", error);
      return null;
    }),
  ]);
  return parseDataset({ periodsCsv, places, tenures, transitions, cities,
    polities, geography, rishonimCandidates, rishonimCenters, cityImages });
}

// Lazy: one illustration file, fetched only when its city card opens.
export async function loadCityImage(stem, { fetchFn = fetch } = {}) {
  const text = await fetchFn(DATA_URLS.cityImage(stem)).then((res) => res.text());
  return parseCityImageScript(text);
}

export async function loadGraph({ url = DATA_URLS.graph, fetchFn = fetch } = {}) {
  return parseGraph(await fetchFn(url).then((res) => res.json()));
}

// Legacy simulation loader, kept for its timeout tests. The live
// map loads the candidate layer through loadDataset above; the
// simulation page itself now redirects to the integrated map.
export async function loadRishonimSimulation({ fetchFn = fetch } = {}) {
  const [candidates, centers] = await Promise.all([
    fetchFn("data/rishonim-candidates.json").then((res) => res.json()),
    fetchFn("data/rishonim-centers.json").then((res) => res.json()),
  ]);
  return parseRishonimSimulation(candidates, centers);
}
