# Rain Now SG

**Live:** <https://mohammadharrisbin.github.io/rain-now-sg/>

![Rain Now SG: will it rain on you in the next 2 hours?](docs/screens/banner.png)

Rain Now SG answers one question for Singapore on one screen: **will it rain on me in the next 2 hours, and when should I go out?**

It reads free, keyless NEA realtime weather data from data.gov.sg. No accounts, no API keys, no tracking, no backend. Just a small static site built with Vite.

## What it does

- **A plain answer first.** "Rain likely in your area in the next 2 hours", "Rains now nearby" or "No rain expected", with the NEA forecast text for your area.
- **Best time to go out.** One line built from the forecast and the rain gauge trend. For example: "Go out now, with an umbrella. NEA forecasts Light Rain for Bishan until 11:00. The nearest gauge (Toa Payoh North) is dry right now."
- **Next 2 hours.** Half-hour steps from now until the forecast period ends.
- **Nearest rain gauge.** Distance, latest 5-minute rainfall total, trend (building, easing or steady) and a one-hour mini chart.
- **Air now.** Temperature and humidity from the nearest NEA station.
- **Your area, remembered.** Pick one of NEA's 47 forecast areas once, or tap "Use my location" to pick the nearest one. The choice stays in localStorage on your device.
- **Honest about failure.** If a request fails or a value is missing, the app says so. Saved data is shown only when a fresh load fails, labelled with the time it was saved. Nothing is made up.

## Screenshots

All screenshots are captured from the running app with live NEA data.

| Answer (phone) | First visit | Area picker |
| --- | --- | --- |
| ![Answer on a phone](docs/screens/mobile.png) | ![First visit with the area picker](docs/screens/start.png) | ![Area picker sheet](docs/screens/area-picker.png) |

![Desktop layout](docs/screens/desktop.png)

## How it works

### Data

| What | Endpoint | Used for |
| --- | --- | --- |
| 2-hour weather forecast | `https://api.data.gov.sg/v1/environment/2-hour-weather-forecast` | The 47 area names, the forecast text, valid period and issue time |
| Realtime rainfall | `https://api.data.gov.sg/v1/environment/rainfall` | Nearest gauge, latest 5-minute total, trend (also with `?date_time=` for 30 and 60 minutes ago) |
| Air temperature | `https://api.data.gov.sg/v1/environment/air-temperature` | Temperature at the nearest station |
| Relative humidity | `https://api.data.gov.sg/v1/environment/relative-humidity` | Humidity at the nearest station |

All four are public, keyless and CORS-enabled. One refresh makes six requests: the forecast, the current rainfall snapshot, two past rainfall snapshots for the trend, temperature and humidity. Each request has a 9-second timeout and no retries.

### From readings to the answer

- **Rainy forecast:** the area's forecast text mentions rain, shower, drizzle, thunder or storm.
- **Wet gauge:** latest 5-minute total of 0.2 mm or more.
- **Nearby rain:** a wet gauge within 5 km of the area's reference point. The nearest gauge is picked the same way.
- **Trend:** latest total compared with the previous snapshot (30 minutes earlier). Up by more than 0.15 mm is *building*, down by more than 0.15 mm is *easing*, otherwise *steady*.

The headline is chosen in this order:

1. No forecast, no text for the area, or the forecast has ended: a warning that says exactly what is missing.
2. Rainy forecast: **Rain likely in your area in the next 2 hours**.
3. Dry forecast, but a wet gauge within 5 km: **Rains now nearby**.
4. Otherwise: **No rain expected**.

The **best time to go out** line:

| NEA forecast | Rain now | Best time line |
| --- | --- | --- |
| Rain | Nearest gauge is wet and easing | "Wait 15–30 minutes if you can" |
| Rain | Nearest gauge is wet and building | "Wait it out if you can" |
| Rain | Nearest gauge is wet and steady | "Wait if you can, or take an umbrella" |
| Rain | Nearest gauge is dry, or rain within 5 km | "Go out now, with an umbrella" |
| Rain | Rain gauge data did not load | "Take an umbrella", and it says the gauge data is missing |
| Dry | Wet gauge within 5 km and easing | "Go out now" |
| Dry | Wet gauge within 5 km, steady or building | "Go out now, with an umbrella" |
| Dry | No wet gauge within 5 km | "Go out now" |

Every line repeats the forecast text and ends at the forecast's end time.

### Freshness and caching

- NEA updates rain gauges every 5 minutes and the 2-hour forecast every 30 minutes.
- The app reloads in the background every 5 minutes while the tab is visible, and when you come back to the tab after 2 minutes or more.
- The last successful response is saved in localStorage (`rain-now-sg.cache.v1`). It is shown only when a fresh load fails, with a notice that says when it was saved.
- If the forecast period has ended, the app shows a warning instead of an answer.
- All times are Singapore time (UTC+8), 24-hour.

### Area and location

- "Use my location" asks the browser for coordinates, finds the nearest forecast area by distance to each area's reference point, and ignores the result if it is more than 40 km away (outside Singapore).
- Coordinates never leave the browser. Only the chosen area name is stored (`rain-now-sg.area.v1`).

## Run locally

Needs Node 20 or newer (the deploy uses Node 24).

```bash
npm install
npm run dev       # local dev server
npm run build     # production build in dist/
npm run preview   # serve the production build
```

There is no lockfile in the repo, so `npm install` resolves the current releases of Vite, `playwright-core` and `@fontsource-variable/inter`.

### Regenerate the screenshots

```bash
npm run build
node scripts/capture.mjs
```

This serves `dist/` on a random local port, opens the app in Chrome and writes `docs/screens/banner.png` (1280x640), `mobile.png`, `desktop.png`, `start.png` and `area-picker.png` using live NEA data. It uses an installed Google Chrome. Without Chrome, run `npx playwright-core install chromium` first. The banner page is `docs/banner.html`.

## Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`:

1. Install dependencies and build the site (Vite `base: '/rain-now-sg/'`).
2. Run `scripts/capture.mjs` and commit any changed screenshots and banner to `docs/screens` with `[skip ci]`, so the repo images match the running app. This step is allowed to fail without blocking a deploy.
3. Upload `dist/` and deploy it to GitHub Pages.

GitHub Pages must be set to deploy from GitHub Actions (Settings → Pages → Source: GitHub Actions).

## Limits

- Rain Now SG is not an official NEA product. Data comes from NEA through data.gov.sg and can be late, partial or unavailable.
- The forecast covers 47 broad areas, not your street, and is one text for the whole 2-hour period. The timeline repeats that text, and the last cell points to the next NEA update (about every 30 minutes).
- "Nearby" is a simple rule: a wet gauge within 5 km of the area's reference point.
- Rainfall readings are 5-minute totals, not hourly rates. The gauge shown is the nearest one, which can still be a few kilometres away.
- The trend compares snapshots 30 minutes apart. It is a hint about what rain is doing now, not a prediction.

## Credits

- Weather data: National Environment Agency, Singapore, via [data.gov.sg](https://data.gov.sg/).
- Typeface: Inter by Rasmus Andersson, SIL Open Font License 1.1 ([docs/Inter-OFL.txt](docs/Inter-OFL.txt)), self-hosted through `@fontsource-variable/inter`.
- Icons: inline SVG drawn for this project.

## Licence

MIT. See [LICENSE](LICENSE).
