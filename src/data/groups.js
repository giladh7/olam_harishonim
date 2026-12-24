// Data layer: the display period groups.
//
// The raw data has eight periods. For a simpler interface the early
// ones collapse into three groups: Tannaim, Amoraim (Land of Israel
// and Babylonia), and Savoraim and Geonim together. The Rishonim
// (period_08, candidate data under source review) are their own
// group. Exilarchs (period_05) belong to no single
// era, so each one joins the group of his own years, by the midpoint of
// his tenure: before 220 Tannaim, 220-499 Amoraim, from 500 Savoraim and
// Geonim. Group labels are UI strings (src/ui/strings.js); colors are
// presentation config (src/config.js).

export const PERIOD_GROUPS = [
  { id: "tannaim", periodIds: ["period_01"] },
  { id: "amoraim", periodIds: ["period_02", "period_03"] },
  { id: "savoraim-geonim", periodIds: ["period_04", "period_06", "period_07"] },
  { id: "rishonim", periodIds: ["period_08"] },
];

const EXILARCH_PERIOD_ID = "period_05";
const AMORAIM_START_YEAR = 220;
const SAVORAIM_START_YEAR = 500;

export function groupIdForPeriod(periodId, midYear) {
  if (periodId === EXILARCH_PERIOD_ID) {
    if (midYear < AMORAIM_START_YEAR) return "tannaim";
    if (midYear < SAVORAIM_START_YEAR) return "amoraim";
    return "savoraim-geonim";
  }
  const group = PERIOD_GROUPS.find((g) => g.periodIds.includes(periodId));
  if (!group) throw new Error(`unknown period id ${JSON.stringify(periodId)}`);
  return group.id;
}
