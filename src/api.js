// Network and parsing for the NEA realtime weather APIs on data.gov.sg (free, no API key).
import { sgtIso, parseForecast, parseStations } from './weather.js';

const API = 'https://api.data.gov.sg/v1/environment/';
const REQUEST_TIMEOUT_MS = 9000;

class DataError extends Error {}

async function fetchJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    } catch (error) {
      if (error?.name === 'AbortError') {
        throw new DataError('The NEA data service took too long to answer. Try again in a moment.');
      }
      throw new DataError('I could not reach data.gov.sg. Check your connection, then try again.');
    }
    if (!res.ok) {
      throw new DataError(`The NEA data service answered with an error (${res.status}). Try again in a moment.`);
    }
    let data;
    try {
      data = await res.json();
    } catch {
      throw new DataError('The NEA data service sent data I could not read. Try again in a moment.');
    }
    const status = data?.api_info?.status;
    if (status && status !== 'healthy') {
      throw new DataError('The NEA data service says it is not healthy right now. Try again in a moment.');
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchRaw() {
  const now = Date.now();
  const [fcRes, rainRes] = await Promise.allSettled([
    fetchJson(`${API}2-hour-weather-forecast`),
    fetchJson(`${API}rainfall`),
  ]);
  const pick = (r) => (r.status === 'fulfilled' ? r.value : null);
  const err = (r) => (r.status === 'rejected' ? r.reason?.message || 'The NEA data service did not answer.' : null);
  const optional = (url) => fetchJson(url).catch(() => null);

  const [rain30, rain60, temp, humidity] = await Promise.all([
    optional(`${API}rainfall?date_time=${encodeURIComponent(sgtIso(now - 30 * 60000))}`),
    optional(`${API}rainfall?date_time=${encodeURIComponent(sgtIso(now - 60 * 60000))}`),
    optional(`${API}air-temperature`),
    optional(`${API}relative-humidity`),
  ]);

  return {
    forecast: pick(fcRes),
    rain: pick(rainRes),
    rain30,
    rain60,
    temp,
    humidity,
    errors: { forecast: err(fcRes), rain: err(rainRes) },
  };
}

export function buildFromRaw(raw) {
  const forecast = raw?.forecast ? parseForecast(raw.forecast) : null;
  const rain = raw?.rain ? parseStations(raw.rain) : null;
  const snapshots = [raw?.rain30, raw?.rain60]
    .filter(Boolean)
    .map((json) => parseStations(json))
    .filter(Boolean)
    .sort((a, b) => (a.timestamp ?? 0) - (b.timestamp ?? 0));
  const temp = raw?.temp ? parseStations(raw.temp) : null;
  const humidity = raw?.humidity ? parseStations(raw.humidity) : null;
  return { forecast, rain, snapshots, temp, humidity };
}

export function liveFailureMessage(raw) {
  if (raw?.errors?.forecast) return raw.errors.forecast;
  if (raw?.forecast && !parseForecast(raw.forecast)) return 'The NEA forecast data came back incomplete. Try again in a moment.';
  return 'The NEA forecast did not load. Try again in a moment.';
}
