// Renders the loading, error, setup and dashboard views.
import { icon, esc } from './icons.js';
import { buildAssessment, fmtTime } from './weather.js';
import { noticesHTML, heroHTML, timelineHTML, cardsHTML } from './panels.js';
import { state } from './state.js';

export function sortedAreas() {
  return (state.data?.forecast?.areas || []).slice().sort((a, b) => a.name.localeCompare(b.name));
}

function hasValidArea() {
  return !!(state.areaName && state.data?.forecast?.areas?.some((a) => a.name === state.areaName));
}

export function render() {
  const view = document.querySelector('#view');
  const areaBtn = document.querySelector('#areaBtn');

  const showAreaBtn = state.status === 'ready' && hasValidArea();
  areaBtn.hidden = !showAreaBtn;
  if (showAreaBtn) document.querySelector('#areaBtnLabel').textContent = state.areaName;

  if (state.status === 'loading') view.innerHTML = loadingHTML();
  else if (state.status === 'error') view.innerHTML = errorHTML();
  else if (!hasValidArea()) view.innerHTML = setupHTML();
  else view.innerHTML = dashboardHTML();

  syncAreaSelects();
  syncGeoButtons();
  renderFoot();
}

export function renderFoot() {
  const row = document.querySelector('#footRow');
  const ready = state.status === 'ready' && state.areaName && hasValidArea();
  row.hidden = !ready;
  if (!ready) return;
  const updated = document.querySelector('#footUpdated');
  const btn = document.querySelector('#refreshBtn');
  updated.textContent = state.source === 'cache'
    ? `Saved data from ${fmtTime(state.cacheAt)} SGT`
    : `Updated ${fmtTime(state.fetchedAt)} SGT`;
  btn.disabled = state.refreshing;
  btn.innerHTML = `${icon('refresh')} ${state.refreshing ? 'Refreshing…' : 'Refresh'}`;
}

export function syncAreaSelects() {
  const areas = sortedAreas();
  const names = areas.map((a) => a.name);
  const sig = names.join('|');
  const current = state.areaName || '';
  const currentValid = !!current && names.includes(current);

  for (const sel of document.querySelectorAll('select[data-area-select]')) {
    const isSetup = sel.id === 'areaSelectSetup';
    if (sig !== state.areasSig || !sel.options.length) {
      const placeholder = isSetup && !currentValid ? '<option value="" disabled>Choose your area…</option>' : '';
      sel.innerHTML = placeholder + areas.map((a) => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
    }
    if (isSetup) {
      if (currentValid) sel.value = current;
      else sel.selectedIndex = 0;
    } else if (currentValid) {
      sel.value = current;
    }
  }
  state.areasSig = sig;
}

export function syncGeoButtons() {
  for (const id of ['geoBtnSetup', 'geoBtnDialog']) {
    const btn = document.getElementById(id);
    if (!btn) continue;
    btn.disabled = state.geolocating;
    btn.innerHTML = `${icon('locate')} ${state.geolocating ? 'Finding your area…' : 'Use my location'}`;
  }
  for (const id of ['geoMsgSetup', 'geoMsgDialog']) {
    const msg = document.getElementById(id);
    if (msg) msg.textContent = state.geoMsg;
  }
}

function loadingHTML() {
  return `<section class="card loading" aria-busy="true">
    <span class="spinner" aria-hidden="true"></span>
    <p>Checking the NEA forecast…</p>
  </section>`;
}

function errorHTML() {
  return `<section class="card error" role="alert">
    <span class="error-icon" aria-hidden="true">${icon('alert')}</span>
    <h1 class="setup-title">NEA data is not available right now</h1>
    <p class="setup-sub">${esc(state.error || 'The NEA forecast did not load.')}</p>
    <button class="btn-primary" type="button" data-action="retry">${icon('refresh')} Try again</button>
  </section>`;
}

function setupHTML() {
  const options = sortedAreas().map((a) => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
  return `<section class="setup">
    <p class="kicker">Singapore · 2-hour rain</p>
    <h1 class="setup-title">Will it rain on you in the next 2 hours?</h1>
    <p class="setup-sub">Pick your area once. Rain Now SG remembers it on this device.</p>
    <div class="card setup-card">
      <label class="field-label" for="areaSelectSetup">Your area</label>
      <div class="select-wrap">
        <select id="areaSelectSetup" class="select" data-area-select>
          <option value="" disabled selected>Choose your area…</option>
          ${options}
        </select>
        <span class="select-caret" aria-hidden="true">${icon('chevron')}</span>
      </div>
      <div class="or"><span>or</span></div>
      <button class="btn-outline" id="geoBtnSetup" type="button" data-action="geo">${icon('locate')} Use my location</button>
      <p class="hint" id="geoMsgSetup" role="status">${esc(state.geoMsg)}</p>
      <p class="fine">Your location stays on this device. It is only used to find the nearest NEA area.</p>
    </div>
  </section>`;
}

// --- Dashboard ---------------------------------------------------------------

function dashboardHTML() {
  const data = state.data;
  const area = data.forecast.areas.find((a) => a.name === state.areaName) || null;
  const assessment = buildAssessment({
    areaName: state.areaName,
    forecastData: data.forecast,
    rainData: data.rain,
    snapshots: data.snapshots,
    now: Date.now(),
  });
  return [
    noticesHTML(assessment),
    heroHTML(assessment),
    timelineHTML(assessment),
    cardsHTML(assessment, area),
  ].join('');
}
