export const DEFAULT_CENTER = [16.0544, 108.2022];

export const VIETNAM_BOUNDS_COORDS = {
  south: 7.7,
  west: 101.7,
  north: 23.7,
  east: 111.8
};

export const MIN_STATION_ZOOM = 12;
export const ROUTE_BUFFER_KM = 0.5;
export const DETOUR_TOP_K = 5;
export const CACHE_TTL_MS = 5 * 60 * 1000;

export const OVERPASS_PROXY_URL = '/api/overpass';
export const OSRM_PROXY_URL = '/api/osrm';
export const NOMINATIM_PROXY_URL = '/api/nominatim';

export const MAP_STYLE_LIGHT = 'https://tiles.openfreemap.org/styles/liberty';
export const MAP_STYLE_DARK = 'https://tiles.openfreemap.org/styles/dark';

export const STORAGE_FAV_KEY = 'vn_fuel_map_favorites_v1';
export const STORAGE_HISTORY_KEY = 'vn_fuel_map_route_history_v1';
export const STORAGE_PLACES_KEY = 'vn_fuel_map_saved_places_v1';
export const STORAGE_NOTES_KEY = 'vn_fuel_map_station_notes_v1';
export const STORAGE_THEME_KEY = 'vn_fuel_map_theme_v1';
export const STORAGE_CUSTOM_HAZARDS_KEY = 'vn_fuel_map_custom_hazards_v1';
export const MAX_ROUTE_HISTORY = 5;

export const FUEL_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21h13M5 21V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v16M5 8h9M15 9h2l2 2v6a2 2 0 0 0 4 0v-5l-2-2"/><path d="M8 12h3"/></svg>';
