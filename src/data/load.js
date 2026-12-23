// Data layer: loading. Fetches the raw files and hands them to the parsers.
// The presentation layer asks for a parsed dataset and never sees raw files.

import { parseDataset, parseCityImagesScript } from "./parse.js?v=7";

export const DATA_URLS = {
  periods: "data/periods.csv",
  places: "data/places.geojson",
  tenures: "data/tenures.geojson",
  transitions: "data/transitions.geojson",
  cities: "data/cities.json",
  cityImages: "data/city-images.js",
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

// Lazy: fetched only when the first city card opens.
export async function loadCityImages({ url = DATA_URLS.cityImages, fetchFn = fetch } = {}) {
  const text = await fetchFn(url).then((res) => res.text());
  return parseCityImagesScript(text);
}
