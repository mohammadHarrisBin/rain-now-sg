// HTML for the answer hero, timeline and detail cards.
import { icon, esc } from './icons.js';
import { WET_MM, fmtTime, fmtMm, trimNum, fmtKm, nearestStation } from './weather.js';
import { state } from './state.js';

export function noticesHTML(a) {
  const list = [];
  if (state.source === 'cache') {
    list.push(state.cacheAt ? `Live NEA data did not load. Showing saved data from ${fmtTime(state.cacheAt)} SGT.` : 'Live NEA data did not load. Showing saved data.');
  }
  if (state.notice) list.push(state.notice);
  if (a.forecast.stale && a.forecast.validEnd) {
    list.push(`The NEA forecast has ended. It was valid until ${fmtTime(a.forecast.validEnd)}.`);
  }
  if (!list.length) return '';
  return list.map((text) => `<div class="notice" role="status">${icon('alert')}<p>${esc(text)}</p></div>`).join('');
}

export function heroHTML(a) {
  const h = a.headline;
  const best = a.best;
  const updated = state.fetchedAt ? `Updated ${fmtTime(state.fetchedAt)} SGT` : '';
  return `<section class="hero${best ? '' : ' hero-solo'}" data-tone="${h.tone}" aria-labelledby="answerTitle">
    <div class="hero-main">
      <div class="hero-head">
        <span class="hero-icon" aria-hidden="true">${icon(h.icon)}</span>
        <div>
          <p class="hero-kicker">${esc(state.areaName)} · next 2 hours</p>
          <p class="hero-clock">${esc(updated)}</p>
        </div>
      </div>
      <h1 class="hero-title" id="answerTitle">${esc(h.title)}</h1>
      <p class="hero-detail">${esc(h.detail)}</p>
    </div>
    ${best ? `<div class="best">
      <p class="best-label">${icon('clock')} Best time to go out</p>
      <p class="best-lead">${esc(best.lead)}</p>
      <p class="best-detail">${esc(best.detail)}</p>
    </div>` : ''}
  </section>`;
}

export function timelineHTML(a) {
  if (!a.timeline.length) return '';
  const cls = a.forecast.cls;
  const cells = a.timeline.map((slot, index) => `<div class="tcell" data-tone="${cls.tone}">
      <span class="tcell-time">${index === 0 ? 'Now' : esc(fmtTime(slot.start))}</span>
      <span class="tcell-icon" aria-hidden="true">${icon(cls.icon)}</span>
      <span class="tcell-text">${esc(cls.short)}</span>
    </div>`).join('');
  return `<section class="card timeline" aria-labelledby="timelineTitle">
    <div class="card-head">
      <h2 class="card-title" id="timelineTitle">Next 2 hours</h2>
      <p class="card-sub">NEA forecast · until ${esc(fmtTime(a.forecast.validEnd))}</p>
    </div>
    <div class="timeline-grid" style="--cols:${a.timeline.length + 1}">
      ${cells}
      <div class="tcell tcell-next">
        <span class="tcell-time">Later</span>
        <span class="tcell-icon" aria-hidden="true">${icon('refresh')}</span>
        <span class="tcell-text">Next update</span>
      </div>
    </div>
  </section>`;
}

export function cardsHTML(a, area) {
  return `<div class="cards">${forecastCard(a)}${gaugeCard(a)}${airCard(area)}</div>`;
}

function cardHead(iconName, label) {
  return `<div class="stat-head"><span class="stat-icon" aria-hidden="true">${icon(iconName)}</span><h2 class="stat-label">${esc(label)}</h2></div>`;
}

function forecastCard(a) {
  const f = a.forecast;
  let body;
  if (f.present && f.hasArea && f.hasText) {
    const meta = [];
    if (f.validEnd) meta.push(`${f.stale ? 'Ended' : 'Valid until'} ${fmtTime(f.validEnd)}`);
    if (f.issuedAt) meta.push(`Issued ${fmtTime(f.issuedAt)}`);
    body = `<p class="stat-value is-text">${esc(f.text)}</p>
      <p class="meta">${esc(meta.join(' · '))}</p>`;
  } else {
    const why = !f.present ? 'The NEA forecast data did not load.' : 'NEA did not publish a forecast for this area.';
    body = `<p class="missing">Not available</p><p class="meta">${esc(why)}</p>`;
  }
  return `<article class="card stat">${cardHead('cloud', 'NEA forecast')}${body}</article>`;
}

const TREND_WORD = { easing: 'Easing', building: 'Getting heavier', steady: 'Steady' };

function gaugeCard(a) {
  const head = cardHead('drop', 'Nearest rain gauge');
  if (!a.rainOk || !a.gauge) {
    const why = a.rainOk ? 'No rain gauge reading is available for this area right now.' : 'The NEA rain gauge data did not load. Live rain readings are not shown.';
    return `<article class="card stat">${head}<p class="missing">Not available</p><p class="meta">${esc(why)}</p></article>`;
  }
  const g = a.gauge;
  const wet = g.value >= WET_MM;
  const at = a.rainAt != null ? `5-minute total at ${fmtTime(a.rainAt)}` : '5-minute total';
  const trend = g.trend ? ` · <span class="trend-${g.trend}">${esc(TREND_WORD[g.trend] || g.trend)}</span>` : '';
  const near = a.wetNear && a.wetNear.id !== g.id
    ? `<p class="gauge-near">Rain nearby: <strong>${esc(fmtMm(a.wetNear.value))}</strong> at ${esc(a.wetNear.name)}, ${esc(fmtKm(a.wetNear.km))} away.</p>`
    : '';
  return `<article class="card stat">${head}
    <p class="stat-value">${esc(trimNum(g.value))}<span class="stat-unit">mm</span><span class="chip ${wet ? 'chip-wet' : 'chip-dry'}">${wet ? 'Raining' : 'Dry'}</span></p>
    <p class="stat-name">${esc(g.name)} · ${esc(fmtKm(g.km))} away</p>
    <p class="meta">${esc(at)}${trend}</p>
    ${sparkHTML(g)}
    ${near}
  </article>`;
}

function sparkHTML(g) {
  if (!g.series || g.series.length < 2) return '';
  const max = Math.max(...g.series.map((p) => p.v), 0.4);
  const cols = g.series.map((p) => {
    const height = p.v > 0 ? Math.max(18, Math.round((p.v / max) * 100)) : 5;
    return `<div class="spark-col">
      <span class="spark-val">${esc(trimNum(p.v))}</span>
      <span class="spark-track"><span class="spark-bar${p.v > 0 ? '' : ' is-zero'}" style="height:${height}%"></span></span>
      <span class="spark-time">${esc(fmtTime(p.t))}</span>
    </div>`;
  }).join('');
  const label = g.series.map((p) => `${fmtTime(p.t)} ${fmtMm(p.v)}`).join(', ');
  return `<div class="spark" role="img" aria-label="Nearest gauge readings: ${esc(label)}">
    <p class="spark-cap">Last hour at this gauge (mm)</p>
    <div class="spark-row">${cols}</div>
  </div>`;
}

function airCard(area) {
  const data = state.data;
  const pick = (set) => {
    if (!set?.stations?.length || !area) return null;
    const s = nearestStation(area, set.stations);
    return s ? { value: s.value, name: s.name, km: s.km } : null;
  };
  const temp = pick(data.temp);
  const humidity = pick(data.humidity);
  const head = cardHead('thermometer', 'Air now');

  if (!temp && !humidity) {
    return `<article class="card stat">${head}<p class="missing">Not available</p><p class="meta">Temperature and humidity data did not load.</p></article>`;
  }

  const tempHTML = temp
    ? `<div class="air-cell"><p class="air-value">${esc(trimNum(temp.value))}<span class="stat-unit">°C</span></p><p class="air-label">Temperature</p><p class="air-sub">${esc(temp.name)} · ${esc(fmtKm(temp.km))} away</p></div>`
    : `<div class="air-cell is-missing"><p class="air-value">—</p><p class="air-label">Temperature</p><p class="air-sub">Not available</p></div>`;
  const humHTML = humidity
    ? `<div class="air-cell"><p class="air-value">${Math.round(humidity.value)}<span class="stat-unit">%</span></p><p class="air-label">Humidity</p><p class="air-sub">${esc(humidity.name)} · ${esc(fmtKm(humidity.km))} away</p></div>`
    : `<div class="air-cell is-missing"><p class="air-value">—</p><p class="air-label">Humidity</p><p class="air-sub">Not available</p></div>`;

  return `<article class="card stat">${head}<div class="air-grid">${tempHTML}${humHTML}</div></article>`;
}
