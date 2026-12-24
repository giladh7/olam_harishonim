// Presentation: pure HTML builder for the city card.
// Kept separate from main.js so rendering can be tested (and timed)
// without a DOM or a map. Event wiring stays in main.js.

import { escapeHtml } from "./html.js?v=31";
import { STRINGS, illustrationAlt, citySagesLabel, formatYearRange } from "./strings.js?v=31";

// Sages of the city across the generations, grouped by period. Buttons
// carry the person id; event wiring stays in main.js.
function citySagesHtml(sages, colorForGroup) {
  if (!sages.length) return "";
  let html = "", lastPeriod = null;
  for (const sage of sages) {
    if (sage.periodLabelHe !== lastPeriod) {
      html += `<h3 class="city-sages-period">${escapeHtml(sage.periodLabelHe)}</h3>`;
      lastPeriod = sage.periodLabelHe;
    }
    html += `<button type="button" class="city-sage" data-sage="${escapeHtml(sage.personId)}">
        <span class="dot" style="background:${escapeHtml(colorForGroup(sage.groupId))}"></span><b>${escapeHtml(sage.nameHe)}</b>
        <span class="years">${escapeHtml(formatYearRange(sage.startYear, sage.endYear))}</span><br>
        <span class="city-sage-role">${escapeHtml(sage.roleHe || "")}</span></button>`;
  }
  return `<details class="city-sages"><summary>${escapeHtml(citySagesLabel(sages.length))}</summary>${html}</details>`;
}

export function cityCardHtml(city, sages = [], colorForGroup = () => "#666") {
  const confidenceHe = STRINGS.confidence[city.confidence] || "";
  return `
      <button id="city-close" type="button" aria-label="${escapeHtml(STRINGS.closeCityCard)}">✕</button>
      <h2>${escapeHtml(city.nameHe)}</h2>
      <div class="city-period">${escapeHtml(city.periodLabelHe)}</div>
      ${city.illustrations.map((image) => `<figure><img src="${escapeHtml(image.src)}" alt="${escapeHtml(illustrationAlt(city.nameHe))}" loading="lazy" />
        <figcaption>${escapeHtml(image.captionHe)}</figcaption></figure>`).join("")}
      ${city.illustrations.length === 0 && !city.candidate ? `<p class="city-noimg">${escapeHtml(STRINGS.noIllustration)}</p>` : ""}
      ${city.candidate ? `<p class="candidate-note">${escapeHtml(STRINGS.rishonimCandidateNote)}</p>` : ""}
      ${city.jewishPresenceHe || city.torahCenterYearsHe ? `<dl>
        <dt>${escapeHtml(STRINGS.jewishPresence)}</dt><dd>${escapeHtml(city.jewishPresenceHe)}</dd>
        <dt>${escapeHtml(STRINGS.torahCenter)}</dt><dd>${escapeHtml(city.torahCenterYearsHe)}</dd>
      </dl>` : ""}
      ${city.summaryHe ? `<p>${escapeHtml(city.summaryHe)}</p>` : ""}
      ${city.keyFactsHe.length ? `<ul>${city.keyFactsHe.map((fact) => `<li>${escapeHtml(fact)}</li>`).join("")}</ul>` : ""}
      <p class="city-uncertainty">${escapeHtml(confidenceHe)}${city.uncertaintyNoteHe ? " · " + escapeHtml(city.uncertaintyNoteHe) : ""}</p>
      ${city.sources.length ? `<p class="city-sources">${escapeHtml(STRINGS.sources)}: ${city.sources.map((url, i) =>
        `<a href="${escapeHtml(url)}" target="_blank" rel="noopener">[${i + 1}]</a>`).join(" ")}</p>` : ""}
      ${citySagesHtml(sages, colorForGroup)}`;
}
