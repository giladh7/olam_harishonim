// Presentation: pure HTML builder for the active-sages list.
// Kept separate from main.js so rendering can be tested (and timed)
// without a DOM or a map. Event wiring stays in main.js.

import { escapeHtml } from "./html.js?v=19";
import { formatYearRange } from "./strings.js?v=19";

export function activeListHtml(tenures, colorForGroup) {
  return tenures.map((tenure) =>
    `<li data-sage="${escapeHtml(tenure.personId || "")}" data-lon="${tenure.coordinates[0]}" data-lat="${tenure.coordinates[1]}" data-place="${escapeHtml(tenure.placeId || "")}">
        <span class="dot" style="background:${colorForGroup(tenure.groupId)}"></span>
        <b>${escapeHtml(tenure.nameHe)}</b> · ${escapeHtml(tenure.roleHe)} · ${escapeHtml(tenure.placeLabelHe)}
        <span class="years">${escapeHtml(formatYearRange(tenure.startYear, tenure.endYear))}</span></li>`).join("");
}
