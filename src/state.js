// App state and localStorage helpers.

const AREA_KEY = 'rain-now-sg.area.v1';
const CACHE_KEY = 'rain-now-sg.cache.v1';

// --- Storage (localStorage can be blocked; the app then keeps working in memory for this visit) ---

export function readArea() {
  try {
    return localStorage.getItem(AREA_KEY) || '';
  } catch {
    return '';
  }
}
export function writeArea(name) {
  try {
    localStorage.setItem(AREA_KEY, name);
  } catch {
    /* storage blocked */
  }
}
export function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function writeCache(value) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(value));
  } catch {
    /* storage full or blocked */
  }
}

export const state = {
  areaName: readArea(),
  status: 'loading', // loading | ready | error
  data: null, // { forecast, rain, snapshots, temp, humidity }
  source: 'live', // live | cache
  cacheAt: null,
  fetchedAt: null,
  error: null,
  notice: null,
  refreshing: false,
  geolocating: false,
  geoMsg: '',
  areasSig: '',
};
