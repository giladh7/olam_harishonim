// Pure click-target decision for overlapping map markers.
// Priority is one clean hierarchy: active sages at a place first
// (marker center), then the place (its label, or the invisible ring
// around the marker), then the polity (its name label, or the anchor
// dot). Distances are in screen pixels; null means no candidate of
// that kind.
export function chooseMapHit(
  { clusterDistance, placeDistance, labelHit, polityDistance,
    polityLabelHit }, radii) {
  if (clusterDistance != null && clusterDistance <= radii.sageHitRadius) {
    return "sages";
  }
  if (labelHit) return "place";
  if (placeDistance != null && placeDistance <= radii.placeHitRadius) {
    return "place";
  }
  if (polityLabelHit) return "polity";
  if (polityDistance != null && polityDistance <= radii.polityHitRadius) {
    return "polity";
  }
  return null;
}
