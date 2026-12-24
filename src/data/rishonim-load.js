// Data layer: loading for the Rishonim simulation page only.
// Kept in its own new module so the simulation page never depends
// on a cached older copy of the shared loader: preview hosts may
// serve a stale module graph, and a missing named export would
// blank the whole page before any text is filled in.

import { parseRishonimSimulation } from "./rishonim.js?v=29";

export async function loadRishonimSimulationPage({ fetchFn = fetch } = {}) {
  const [candidates, centers, strings] = await Promise.all([
    fetchFn("data/rishonim-candidates.json").then((res) => {
      if (!res.ok) throw new Error(`candidates ${res.status}`);
      return res.json();
    }),
    fetchFn("data/rishonim-centers.json").then((res) => {
      if (!res.ok) throw new Error(`centers ${res.status}`);
      return res.json();
    }),
    // UI strings are data values here so the page survives a stale
    // cached copy of the shared strings module.
    fetchFn("data/rishonim-simulation-strings.json")
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null),
  ]);
  return { dataset: parseRishonimSimulation(candidates, centers), strings };
}
