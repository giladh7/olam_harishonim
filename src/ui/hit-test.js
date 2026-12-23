// Pure click-target decision for overlapping map markers.
// Priority is one clean hierarchy: active sages at a place first
// (marker center), then the place (its label, or the invisible ring
// around the marker), then the polity marker. Distances are in screen
// pixels; null means no candidate of that kind.
export function chooseMapHit(
  { clusterDistance, placeDistance, labelHit, polityDistance }, radii) {
  if (clusterDistance != null && clusterDistance <= radii.sageHitRadius) {
    return "sages";
  }
  if (labelHit) return "place";
  if (placeDistance != null && placeDistance <= radii.placeHitRadius) {
    return "place";
  }
  if (polityDistance != null && polityDistance <= radii.polityHitRadius) {
    return "polity";
  }
  return null;
}
