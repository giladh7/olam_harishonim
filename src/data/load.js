// Data layer: loading. Fetches the raw files and hands them to the parsers.
// The presentation layer asks for a parsed dataset and never sees raw files.

import { parseDataset, parseGraph, parseCityImageScript } from "./parse.js?v=13";

export const DATA_URLS = {
  periods: "data/periods.csv",
  places: "data/places.geojson",
  tenures: "data/tenures.geojson",
  transitions: "data/transitions.geojson",
  cities: "data/cities.json",
  graph: "data/graph.json",
  cityImage: (stem) => `data/city-images/${stem}.js`,
};

export async function loadDataset({ urls = DATA_URLS, fetchFn = fetch, cityImages = {} } = {}) {
  const [periodsCsv, places, tenures, transitions, cities] = await Promise.all([
    fetchFn(urls.periods).then((res) => res.text()),
    fetchFn(urls.places).then((res) => res.json()),
    fetchFn(urls.tenures).then((res) => res.json()),
    fetchFn(urls.transitions).then((res) => res.json()),
    // City cards are an enhancement: a failure here must not break the map.
    fetchFn(urls.cities).then((res) => res.json()).catch((error) => {
      console.warn("cities.json failed to load", error);
      return {};
    }),
  ]);
  return parseDataset({ periodsCsv, places, tenures, transitions, cities, cityImages });
}

// Lazy: one illustration file, fetched only when its city card opens.
export async function loadCityImage(stem, { fetchFn = fetch } = {}) {
  const text = await fetchFn(DATA_URLS.cityImage(stem)).then((res) => res.text());
  return parseCityImageScript(text);
}

export async function loadGraph({ url = DATA_URLS.graph, fetchFn = fetch } = {}) {
  return parseGraph(await fetchFn(url).then((res) => res.json()));
}
