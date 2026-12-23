// Pure click-target decision for overlapping sage and place markers.
// Sages sit exactly on their place point, so a click near the center
// belongs to the sage, a click on the ring around it belongs to the
// place, and a click on the place label always belongs to the place.
// Distances are in screen pixels; null means no candidate of that kind.
export function chooseMapHit({ sageDistance, placeDistance, labelHit }, radii) {
  if (sageDistance != null && sageDistance <= radii.sageHitRadius) return "sage";
  if (labelHit) return "place";
  if (placeDistance != null && placeDistance <= radii.placeHitRadius) return "place";
  if (sageDistance != null && sageDistance <= radii.placeHitRadius) return "sage";
  return null;
}
