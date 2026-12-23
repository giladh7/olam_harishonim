// Presentation: pure HTML builder for the city card.
// Kept separate from main.js so rendering can be tested (and timed)
// without a DOM or a map. Event wiring stays in main.js.

import { escapeHtml } from "./html.js?v=6";
import { STRINGS, illustrationAlt } from "./strings.js?v=6";

export function cityCardHtml(city) {
  const confidenceHe = STRINGS.confidence[city.confidence] || "";
  return `
      <button id="city-close" type="button" aria-label="${escapeHtml(STRINGS.closeCityCard)}">✕</button>
      <h2>${escapeHtml(city.nameHe)}</h2>
      <div class="city-period">${escapeHtml(city.periodLabelHe)}</div>
      ${city.illustrations.map((image) => `<figure><img src="${escapeHtml(image.src)}" alt="${escapeHtml(illustrationAlt(city.nameHe))}" loading="lazy" />
        <figcaption>${escapeHtml(image.captionHe)}</figcaption></figure>`).join("")}
      ${city.illustrations.length === 0 ? `<p class="city-noimg">${escapeHtml(STRINGS.noIllustration)}</p>` : ""}
      <dl>
        <dt>${escapeHtml(STRINGS.jewishPresence)}</dt><dd>${escapeHtml(city.jewishPresenceHe)}</dd>
        <dt>${escapeHtml(STRINGS.torahCenter)}</dt><dd>${escapeHtml(city.torahCenterYearsHe)}</dd>
      </dl>
      <p>${escapeHtml(city.summaryHe)}</p>
      <ul>${city.keyFactsHe.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>
      <p class="city-uncertainty">${escapeHtml(confidenceHe)}${city.uncertaintyNoteHe ? " · " + escapeHtml(city.uncertaintyNoteHe) : ""}</p>
      ${city.sources.length ? `<p class="city-sources">${escapeHtml(STRINGS.sources)}: ${city.sources.map((url, i) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">[${i + 1}]</a>`).join(" ")}</p>` : ""}`;
}
