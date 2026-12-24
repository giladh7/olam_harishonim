// Data layer: loading for the Rishonim simulation page only.
// Kept in its own new module so the simulation page never depends
// on a cached older copy of the shared loader: preview hosts may
// serve a stale module graph, and a missing named export would
// blank the whole page before any text is filled in.

import { parseRishonimSimulation } from "./rishonim.js?v=31";

export const SIMULATION_LOAD_TIMEOUT_MS = 8000;

// Every fetch races a deadline and is aborted past it, so a hung
// preview host or network can never leave the page on its loading
// text forever: the caller gets a rejection and shows an error.
export function fetchJsonWithTimeout(fetchFn, url, timeoutMs) {
  const controller = typeof AbortController === "function"
    ? new AbortController() : null;
  let timer = null;
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      if (controller) controller.abort();
      reject(new Error(`timeout loading ${url}`));
    }, timeoutMs);
  });
  const request = Promise.resolve()
    .then(() => fetchFn(url, controller ? { signal: controller.signal } : undefined))
    .then((res) => {
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      return res.json();
    });
  return Promise.race([request, deadline]).finally(() => clearTimeout(timer));
}

export async function loadRishonimSimulationPage({
  fetchFn = fetch,
  timeoutMs = SIMULATION_LOAD_TIMEOUT_MS,
} = {}) {
  const [candidates, centers, strings] = await Promise.all([
    fetchJsonWithTimeout(fetchFn, "data/rishonim-candidates.json", timeoutMs),
    fetchJsonWithTimeout(fetchFn, "data/rishonim-centers.json", timeoutMs),
    // UI strings are data values here so the page survives a stale
    // cached copy of the shared strings module. A strings failure
    // alone never blocks the dataset.
    fetchJsonWithTimeout(fetchFn, "data/rishonim-simulation-strings.json", timeoutMs)
      .catch(() => null),
  ]);
  return { dataset: parseRishonimSimulation(candidates, centers), strings };
}
