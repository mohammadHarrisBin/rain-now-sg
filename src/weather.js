// Pure logic for Rain Now SG.
// Parses NEA data from data.gov.sg, picks the nearest gauges, and turns the
// 2-hour forecast plus the rain-gauge trend into plain-English advice.

export const WET_MM = 0.2; // NEA rain gauges tip in 0.2 mm steps
export const NEARBY_KM = 5; // a gauge inside this radius counts as "nearby"
const TREND_STEP_MM = 0.15;
const SLOT_MS = 30 * 60 * 1000;

const timeFmt = new Intl.DateTimeFormat('en-SG', {
  timeZone: 'Asia/Singapore',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** Singapore clock time, e.g. "09:04". */
export function fmtTime(ms) {
  if (!Number.isFinite(ms)) return '';
  const parts = timeFmt.formatToParts(new Date(ms));
  const hour = (parts.find((p) => p.type === 'hour')?.value || '').padStart(2, '0');
  const minute = (parts.find((p) => p.type === 'minute')?.value || '').padStart(2, '0');
  return `${hour}:${minute}`;
}

/** ISO 8601 timestamp in Singapore time (UTC+8, no daylight saving). */
export function sgtIso(ms) {
  return `${new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 19)}+08:00`;
}

export function haversineKm(a, b) {
  const R = 6371;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** "0.2", "1", "12.5" */
export function trimNum(value, digits = 1) {
  if (!Number.isFinite(value)) return '';
  return String(Number(value.toFixed(digits)));
}

export function fmtMm(value) {
  if (!Number.isFinite(value)) return '';
  return `${trimNum(value)} mm`;
}

/** "0.8 km", "under 0.1 km", "12 km" */
export function fmtKm(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 0.1) return 'under 0.1 km';
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

/** "0.8 km away", "close by" */
export function distPhrase(km) {
  if (!Number.isFinite(km)) return '';
  return km < 0.15 ? 'close by' : `${km.toFixed(1)} km away`;
}

/**
 * Sort an NEA forecast text into rain / no rain, with a short label and icon.
 * NEA texts look like "Light Showers", "Moderate Rain", "Partly Cloudy (Day)".
 */
export function classifyForecast(text) {
  const raw = typeof text === 'string' ? text.trim() : '';
  const t = raw.toLowerCase();
  if (!t) return { rainy: false, severity: 0, tone: 'unknown', icon: 'unknown', short: 'No forecast' };

  if (/rain|shower|drizzle|thunder|storm/.test(t)) {
    const thunder = /thunder|lightning|storm/.test(t);
    const heavy = /heavy/.test(t);
    const light = /light|drizzle|passing/.test(t) && !heavy && !thunder;
    const severity = thunder || heavy ? 3 : light ? 1 : 2;
    const icon = thunder || heavy ? 'storm' : 'rain';
    let short = 'Rain';
    if (thunder) short = heavy ? 'Heavy storm' : 'Thundery';
    else if (heavy) short = /shower/.test(t) ? 'Heavy showers' : 'Heavy rain';
    else if (/drizzle/.test(t)) short = 'Drizzle';
    else if (/light shower/.test(t)) short = 'Light showers';
    else if (/passing shower/.test(t)) short = 'Showers';
    else if (/light rain/.test(t)) short = 'Light rain';
    else if (/shower/.test(t)) short = 'Showers';
    return { rainy: true, severity, tone: icon === 'storm' ? 'storm' : 'rain', icon, short };
  }
  if (/partly cloudy/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'partly', short: 'Partly cloudy' };
  if (/cloudy/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'cloud', short: 'Cloudy' };
  if (/fair|warm|sunny|clear/.test(t)) return { rainy: false, severity: 0, tone: 'sun', icon: 'sun', short: /warm/.test(t) ? 'Fair, warm' : 'Fair' };
  if (/haz/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'haze', short: 'Hazy' };
  if (/mist/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'haze', short: 'Misty' };
  if (/fog/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'haze', short: 'Foggy' };
  if (/wind/.test(t)) return { rainy: false, severity: 0, tone: 'cloud', icon: 'wind', short: 'Windy' };
  return { rainy: false, severity: 0, tone: 'cloud', icon: 'cloud', short: raw };
}

/** Parse the 2-hour weather forecast API response. Returns null when unusable. */
export function parseForecast(json) {
  const item = json?.items?.[0];
  const metas = Array.isArray(json?.area_metadata) ? json.area_metadata : [];
  if (!item || !Array.isArray(item.forecasts) || !metas.length) return null;

  const textByArea = new Map();
  for (const f of item.forecasts) {
    if (f && typeof f.area === 'string') {
      textByArea.set(f.area, typeof f.forecast === 'string' ? f.forecast : null);
    }
  }

  const areas = [];
  for (const m of metas) {
    const lat = m?.label_location?.latitude;
    const lng = m?.label_location?.longitude;
    if (!m?.name || typeof lat !== 'number' || typeof lng !== 'number') continue;
    areas.push({
      name: m.name,
      lat,
      lng,
      forecast: textByArea.has(m.name) ? textByArea.get(m.name) : null,
    });
  }

  const validStart = Date.parse(item.valid_period?.start ?? '');
  const validEnd = Date.parse(item.valid_period?.end ?? '');
  const issuedAt = Date.parse(item.update_timestamp ?? item.timestamp ?? '');
  if (!areas.length || !Number.isFinite(validStart) || !Number.isFinite(validEnd)) return null;

  return {
    areas,
    validStart,
    validEnd,
    issuedAt: Number.isFinite(issuedAt) ? issuedAt : null,
  };
}

/**
 * Parse any NEA station-reading response (rainfall, air temperature,
 * relative humidity). Returns stations with a numeric reading only.
 */
export function parseStations(json) {
  const item = json?.items?.[0];
  const metas = Array.isArray(json?.metadata?.stations) ? json.metadata.stations : [];
  if (!item || !Array.isArray(item.readings) || !metas.length) return null;

  const metaById = new Map(metas.map((s) => [s.id, s]));
  const stations = [];
  for (const r of item.readings) {
    const s = metaById.get(r?.station_id);
    const value = typeof r?.value === 'number' && Number.isFinite(r.value) ? r.value : null;
    const lat = s?.location?.latitude;
    const lng = s?.location?.longitude;
    if (!s || value === null || typeof lat !== 'number' || typeof lng !== 'number') continue;
    stations.push({ id: s.id, name: stationName(s), lat, lng, value });
  }
  if (!stations.length) return null;

  const timestamp = Date.parse(item.timestamp ?? '');
  return { stations, timestamp: Number.isFinite(timestamp) ? timestamp : null };
}

function stationName(s) {
  const name = typeof s.name === 'string' ? s.name.trim() : '';
  if (!name || name === s.id || /^S\d+$/i.test(name)) return `Station ${s.id}`;
  return name;
}

/** Nearest station to `origin` ({ lat, lng }), optionally filtered. Adds `km`. */
export function nearestStation(origin, stations, filter) {
  let best = null;
  for (const s of stations || []) {
    if (filter && !filter(s)) continue;
    const km = haversineKm(origin, s);
    if (!best || km < best.km) best = { ...s, km };
  }
  return best;
}

/** Readings at one gauge over time, oldest first, ending with the current one. */
export function gaugeSeries(stationId, rain, snapshots) {
  const points = new Map();
  for (const snap of snapshots || []) {
    if (!snap || !Number.isFinite(snap.timestamp) || !Array.isArray(snap.stations)) continue;
    const s = snap.stations.find((x) => x.id === stationId);
    if (s) points.set(snap.timestamp, s.value);
  }
  if (rain && Array.isArray(rain.stations)) {
    const cur = rain.stations.find((x) => x.id === stationId);
    if (cur) points.set(Number.isFinite(rain.timestamp) ? rain.timestamp : Date.now(), cur.value);
  }
  return [...points.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ t, v }));
}

export function trendFromSeries(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  if (last.v > prev.v + TREND_STEP_MM) return 'building';
  if (last.v < prev.v - TREND_STEP_MM) return 'easing';
  return 'steady';
}

/**
 * Half-hour slots for the timeline, from now until the NEA forecast ends.
 * At most 4 slots; the UI adds a "Later / new forecast" cell after them.
 */
export function buildTimeline({ validStart, validEnd, now }) {
  const slots = [];
  if (!Number.isFinite(validStart) || !Number.isFinite(validEnd) || !Number.isFinite(now)) return slots;
  let t = Math.max(Math.floor(now / SLOT_MS) * SLOT_MS, validStart);
  while (t < validEnd && slots.length < 4) {
    slots.push({ start: t, end: Math.min(t + SLOT_MS, validEnd) });
    t += SLOT_MS;
  }
  return slots;
}

function trendNote(g) {
  if (!g || !g.trend || !Array.isArray(g.series) || g.series.length < 2) return null;
  const last = g.series[g.series.length - 1];
  const prev = g.series[g.series.length - 2];
  return `${fmtMm(prev.v)} at ${fmtTime(prev.t)} → ${fmtMm(last.v)} at ${fmtTime(last.t)}`;
}

function bestTimeFor({ cls, areaName, fore, endTime, gauge, wetNear }) {
  if (!cls) return null;
  const until = `until ${endTime}`;
  const at = (g) => `${g.name} (${distPhrase(g.km)})`;

  if (cls.rainy) {
    // NEA says rain is coming to this area.
    if (gauge && gauge.value >= WET_MM) {
      const note = trendNote(gauge);
      if (gauge.trend === 'easing' && note) {
        return {
          lead: 'Wait 15–30 minutes if you can',
          detail: `Rain is falling at ${at(gauge)} but easing (${note}). Check again before you head out.`,
        };
      }
      if (gauge.trend === 'building' && note) {
        return {
          lead: 'Wait it out if you can',
          detail: `Rain is getting heavier at ${at(gauge)} (${note}). NEA forecasts ${fore} ${until}.`,
        };
      }
      return {
        lead: 'Wait if you can, or take an umbrella',
        detail: `Rain is falling at ${at(gauge)} (${fmtMm(gauge.value)} in the last 5 min). NEA forecasts ${fore} ${until}.`,
      };
    }
    if (wetNear) {
      return {
        lead: 'Go out now, with an umbrella',
        detail: `NEA forecasts ${fore} for ${areaName} ${until}. Rain is already falling ${distPhrase(wetNear.km)} at ${wetNear.name}.`,
      };
    }
    if (gauge) {
      return {
        lead: 'Go out now, with an umbrella',
        detail: `NEA forecasts ${fore} for ${areaName} ${until}. The nearest gauge (${gauge.name}) is dry right now.`,
      };
    }
    return {
      lead: 'Take an umbrella',
      detail: `NEA forecasts ${fore} for ${areaName} ${until}. Rain gauge data did not load, so I can't see where rain is falling now.`,
    };
  }

  // NEA says no rain for this area.
  if (wetNear) {
    const note = trendNote(wetNear);
    if (wetNear.trend === 'easing' && note) {
      return {
        lead: 'Go out now',
        detail: `Rain is easing at ${at(wetNear)} (${note}), and NEA forecasts ${fore} for ${areaName} ${until}.`,
      };
    }
    if (wetNear.trend === 'building' && note) {
      return {
        lead: 'Go out now, with an umbrella',
        detail: `Rain is falling and getting heavier at ${at(wetNear)} (${note}), while NEA forecasts ${fore} for ${areaName} ${until}.`,
      };
    }
    return {
      lead: 'Go out now, with an umbrella',
      detail: `NEA forecasts ${fore} for ${areaName} ${until}, but rain is falling ${distPhrase(wetNear.km)} at ${wetNear.name} (${fmtMm(wetNear.value)} in the last 5 min).`,
    };
  }
  if (gauge && gauge.value >= WET_MM) {
    return {
      lead: 'Go out now',
      detail: `No rain is forecast for ${areaName} ${until}. The nearest gauge (${gauge.name}) reads rain, but it is ${fmtKm(gauge.km)} away.`,
    };
  }
  if (gauge) {
    return {
      lead: 'Go out now',
      detail: `No rain is forecast for ${areaName} ${until}. Your nearest gauge (${gauge.name}) is dry, and no gauge within ${NEARBY_KM} km reads rain.`,
    };
  }
  return {
    lead: 'Go out now',
    detail: `No rain is forecast for ${areaName} ${until}. Rain gauge data did not load, so check the sky before a long trip.`,
  };
}

/**
 * Turn the loaded NEA data into everything one screen needs.
 * Never fills gaps with guesses: missing inputs stay missing and the copy says so.
 */
export function buildAssessment({ areaName, forecastData, rainData, snapshots, now = Date.now() }) {
  const area = forecastData?.areas?.find((a) => a.name === areaName) || null;
  const text = typeof area?.forecast === 'string' && area.forecast.trim() ? area.forecast.trim() : null;
  const cls = classifyForecast(text);
  const validEnd = Number.isFinite(forecastData?.validEnd) ? forecastData.validEnd : null;
  const stale = !!(forecastData && validEnd && validEnd <= now);
  const ok = !!(forecastData && area && text && validEnd && !stale);

  const forecast = {
    present: !!forecastData,
    hasArea: !!area,
    hasText: !!text,
    ok,
    stale,
    text,
    cls,
    validStart: Number.isFinite(forecastData?.validStart) ? forecastData.validStart : null,
    validEnd,
    issuedAt: Number.isFinite(forecastData?.issuedAt) ? forecastData.issuedAt : null,
  };

  let gauge = null;
  let wetNear = null;
  if (area && rainData?.stations?.length) {
    const nearest = nearestStation(area, rainData.stations);
    if (nearest) {
      const series = gaugeSeries(nearest.id, rainData, snapshots);
      gauge = { ...nearest, series, trend: trendFromSeries(series) };
    }
    const wet = nearestStation(
      area,
      rainData.stations,
      (s) => s.value >= WET_MM && haversineKm(area, s) <= NEARBY_KM,
    );
    if (wet) {
      const series = gaugeSeries(wet.id, rainData, snapshots);
      wetNear = { ...wet, series, trend: trendFromSeries(series) };
    }
  }

  let headline;
  if (!areaName) {
    headline = { tone: 'warn', icon: 'alert', title: 'Pick your area to see the forecast', detail: '' };
  } else if (!forecastData) {
    headline = {
      tone: 'warn',
      icon: 'alert',
      title: 'NEA forecast is not available right now',
      detail: `I can't tell you if rain is coming to ${areaName} without it.`,
    };
  } else if (!area || !text) {
    headline = {
      tone: 'warn',
      icon: 'alert',
      title: `No NEA forecast for ${areaName} right now`,
      detail: 'NEA did not publish a forecast text for this area. Rain gauge readings are shown below if they loaded.',
    };
  } else if (stale) {
    headline = {
      tone: 'warn',
      icon: 'clock',
      title: 'The NEA forecast is out of date',
      detail: `The newest forecast for ${areaName} ended at ${fmtTime(validEnd)}. Tap Refresh to check for a newer one.`,
    };
  } else if (cls.rainy) {
    headline = {
      tone: 'rain',
      icon: cls.icon,
      title: 'Rain likely in your area in the next 2 hours',
      detail: `NEA forecasts ${text} for ${areaName} until ${fmtTime(validEnd)}.`,
    };
  } else if (wetNear) {
    headline = {
      tone: 'nearby',
      icon: 'rain',
      title: 'Rains now nearby',
      detail: `Rain is falling ${distPhrase(wetNear.km)} at ${wetNear.name} (${fmtMm(wetNear.value)} in the last 5 minutes). NEA forecasts ${text} for your area until ${fmtTime(validEnd)}.`,
    };
  } else {
    headline = {
      tone: 'dry',
      icon: cls.icon,
      title: 'No rain expected',
      detail: `NEA forecasts ${text} for ${areaName} until ${fmtTime(validEnd)}.`,
    };
  }

  const timeline = ok ? buildTimeline({ validStart: forecast.validStart, validEnd, now }) : [];

  const best = ok
    ? bestTimeFor({
        cls,
        areaName,
        fore: text,
        endTime: fmtTime(validEnd),
        gauge,
        wetNear,
      })
    : null;

  return {
    areaName,
    forecast,
    gauge,
    wetNear,
    rainOk: !!rainData,
    rainAt: Number.isFinite(rainData?.timestamp) ? rainData.timestamp : null,
    timeline,
    headline,
    best,
  };
}
