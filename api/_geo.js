export const VN_BOUNDS = {
  south: 7.7,
  west: 101.7,
  north: 23.7,
  east: 111.8
};

export const BBOX_GRID_STEP = 0.01;
export const MAX_BBOX_SPAN_DEG = 1.5;
export const MAX_AROUND_RADIUS_M = 2000;

export function isInVietnam(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= VN_BOUNDS.south &&
    lat <= VN_BOUNDS.north &&
    lon >= VN_BOUNDS.west &&
    lon <= VN_BOUNDS.east
  );
}

export function validateAndSnapBbox(south, west, north, east, step = BBOX_GRID_STEP) {
  if (![south, west, north, east].every(Number.isFinite)) {
    throw new Error('Bbox contains non-numeric coordinates');
  }
  if (south >= north || west >= east) {
    throw new Error('Invalid bbox ordering (south < north, west < east required)');
  }
  if (!isInVietnam(south, west) || !isInVietnam(north, east)) {
    throw new Error('Bbox coordinates must be within Vietnam bounds');
  }
  if (north - south > MAX_BBOX_SPAN_DEG || east - west > MAX_BBOX_SPAN_DEG) {
    throw new Error(`Bbox area too large (max ${MAX_BBOX_SPAN_DEG}° per side)`);
  }

  const inv = Math.round(1 / step);
  const snappedSouth = Math.max(VN_BOUNDS.south, Math.floor((south + 1e-9) * inv) / inv);
  const snappedWest = Math.max(VN_BOUNDS.west, Math.floor((west + 1e-9) * inv) / inv);
  const snappedNorth = Math.min(VN_BOUNDS.north, Math.ceil((north - 1e-9) * inv) / inv);
  const snappedEast = Math.min(VN_BOUNDS.east, Math.ceil((east - 1e-9) * inv) / inv);

  return {
    south: snappedSouth.toFixed(2),
    west: snappedWest.toFixed(2),
    north: snappedNorth.toFixed(2),
    east: snappedEast.toFixed(2)
  };
}
