// Rain Now SG: loads NEA data, remembers the area, and wires up the UI.
import './style.css';
import './panels.css';
import { fmtTime, fmtKm, haversineKm } from './weather.js';
import { fetchRaw, buildFromRaw, liveFailureMessage } from './api.js';
import { state, readCache, writeCache, writeArea } from './state.js';
import { render, renderFoot, syncAreaSelects, syncGeoButtons, sortedAreas } from './views.js';

const REFRESH_MS = 5 * 60 * 1000;
const WAKE_MS = 2 * 60 * 1000;

let loadSeq = 0;

async function loadData({ soft = false } = {}) {
  if (soft && state.refreshing) return;
  const seq = ++loadSeq;

  if (soft) {
    state.refreshing = true;
    renderFoot();
  } else {
    state.status = 'loading';
    state.error = null;
    render();
  }

  const raw = await fetchRaw();
  if (seq !== loadSeq) return;

  const parsed = buildFromRaw(raw);

  if (parsed.forecast) {
    state.data = parsed;
    state.source = 'live';
    state.cacheAt = null;
    state.fetchedAt = Date.now();
    state.status = 'ready';
    state.error = null;
    state.notice = null;
    state.refreshing = false;
    writeCache({
      savedAt: state.fetchedAt,
      raw: { forecast: raw.forecast, rain: raw.rain, rain30: raw.rain30, rain60: raw.rain60, temp: raw.temp, humidity: raw.humidity },
    });
    render();
    return;
  }

  const failure = liveFailureMessage(raw);

  if (soft) {
    state.refreshing = false;
    state.notice = `Could not refresh: ${failure} Showing data from ${fmtTime(state.fetchedAt)} SGT.`;
    render();
    return;
  }

  // Live forecast failed: fall back to the last saved copy, clearly labelled.
  const cache = readCache();
  const cached = cache?.raw ? buildFromRaw(cache.raw) : null;
  if (cached?.forecast) {
    state.data = cached;
    state.source = 'cache';
    state.cacheAt = Number.isFinite(cache.savedAt) ? cache.savedAt : null;
    state.fetchedAt = state.cacheAt || Date.now();
    state.status = 'ready';
    state.error = null;
    state.notice = null;
    state.refreshing = false;
    render();
    return;
  }

  state.status = 'error';
  state.error = failure;
  state.refreshing = false;
  render();
}

// --- Area picker, location and events -----------------------------------------

const dialog = document.querySelector('#areaDialog');

function openSheet() {
  state.geoMsg = '';
  syncAreaSelects();
  syncGeoButtons();
  if (!dialog.open) dialog.showModal();
  syncAreaSelects();
  syncGeoButtons();
}

function closeSheet() {
  if (dialog.open) dialog.close();
}

function chooseArea(name) {
  if (!name) return;
  state.areaName = name;
  state.geoMsg = '';
  state.notice = null;
  writeArea(name);
  closeSheet();
  render();
  window.scrollTo(0, 0);
}

function useMyLocation() {
  if (state.geolocating) return;

  if (!('geolocation' in navigator)) {
    state.geoMsg = 'This browser cannot share your location. Pick your area from the list.';
    syncGeoButtons();
    return;
  }
  if (!window.isSecureContext) {
    state.geoMsg = 'Location needs an https connection. Pick your area from the list.';
    syncGeoButtons();
    return;
  }
  const areas = sortedAreas();
  if (!areas.length) {
    state.geoMsg = 'The area list has not loaded yet. Pick your area from the list.';
    syncGeoButtons();
    return;
  }

  state.geolocating = true;
  state.geoMsg = 'Finding your nearest NEA area…';
  syncGeoButtons();

  navigator.geolocation.getCurrentPosition(
    (position) => {
      state.geolocating = false;
      const me = { lat: position.coords.latitude, lng: position.coords.longitude };
      let best = null;
      for (const area of areas) {
        const km = haversineKm(me, area);
        if (!best || km < best.km) best = { ...area, km };
      }
      if (!best) {
        state.geoMsg = 'I could not match your location to an NEA area. Pick your area from the list.';
        syncGeoButtons();
        return;
      }
      if (best.km > 40) {
        state.geoMsg = `You look far from Singapore. The nearest NEA area is ${best.name}, ${fmtKm(best.km)} away. Pick your area from the list.`;
        syncGeoButtons();
        return;
      }
      chooseArea(best.name);
    },
    (error) => {
      state.geolocating = false;
      const messages = {
        1: 'Location permission was blocked. Pick your area from the list.',
        2: 'Your location is not available right now. Pick your area from the list.',
        3: 'Finding your location took too long. Pick your area from the list.',
      };
      state.geoMsg = messages[error.code] || 'I could not get your location. Pick your area from the list.';
      syncGeoButtons();
    },
    { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
  );
}

document.addEventListener('click', (event) => {
  const el = event.target.closest?.('[data-action]');
  if (!el || el.disabled) return;
  const action = el.dataset.action;
  if (action === 'open-area') openSheet();
  else if (action === 'close-area') closeSheet();
  else if (action === 'geo') useMyLocation();
  else if (action === 'retry') loadData();
  else if (action === 'refresh') loadData({ soft: true });
});

document.addEventListener('change', (event) => {
  const select = event.target.closest?.('select[data-area-select]');
  if (select && select.value) chooseArea(select.value);
});

dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closeSheet();
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.status !== 'ready' || state.refreshing) return;
  if (Date.now() - (state.fetchedAt || 0) >= WAKE_MS) loadData({ soft: true });
});

// NEA refreshes rain gauges every 5 minutes and the 2-hour forecast every 30 minutes.
setInterval(() => {
  if (document.visibilityState !== 'visible' || state.status !== 'ready' || state.refreshing) return;
  if (Date.now() - (state.fetchedAt || 0) >= REFRESH_MS) loadData({ soft: true });
}, 60 * 1000);

loadData();
