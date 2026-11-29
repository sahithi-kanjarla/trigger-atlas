# Trigger Atlas

**Parametric rain insurance for India, built on 20 years of official IMD rainfall, with an honest measure of who it fails.**

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Apache Airflow](https://img.shields.io/badge/Apache%20Airflow-017CEE?logo=apacheairflow&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=black)
![Docker](https://img.shields.io/badge/Docker%20Compose-2496ED?logo=docker&logoColor=white)

**Live demo:** `https://<your-project>.vercel.app` (to be added after deployment, see [docs/DEPLOY.md](docs/DEPLOY.md))

> Weather data is real. Policies are fictional samples. No real money moves.

![Hyderabad flood replay: on 14 Oct 2020, 190 mm fell and all 15 sample policies would have paid ₹11,500](docs/screenshots/hyderabad-flood-replay.png)

## Contents

- [Overview](#overview)
- [Features](#features)
- [Key findings](#key-findings)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Engineering decisions](#engineering-decisions)
- [Getting started](#getting-started)
- [Hosted demo](#hosted-demo)
- [Project structure](#project-structure)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Data sources and attribution](#data-sources-and-attribution)

## Overview

**Parametric (weather-index) insurance** pays a fixed amount automatically when a measurement crosses a
threshold, for example "₹300 if rain at your location exceeds 80 mm in a day". There is no claim form
and no surveyor, so payouts are fast and cheap to administer.

The trade-off is **basis risk**: the payout follows the measurement, not the person's actual experience.
Rain is highly local, so a policyholder can be flooded while the nearest measurement stays below the
trigger, or the other way round.

Trigger Atlas implements a small version of such a system end to end:
- a daily data pipeline,
- an idempotent payout engine,
- a review queue for bad data,
- an interactive map of India.

It then uses 20 years of real rainfall to quantify basis risk and compare trigger designs.

## Features

| Area | What it does |
|---|---|
| **India rain map** | Zoomable map of India with rain, temperature and cloud layers drawn as a smooth overlay. Search a city or click anywhere to see that day's values, a 30-day rain chart against the trigger, a 20-year "would this have paid?" backtest and a neighbour-mismatch score. |
| **Hyderabad payout engine** | 15 sample policies on real Hyderabad PIN codes, with tiered payouts: 80 mm → ₹300, 120 mm → ₹600, 150 mm+ → ₹1,000. A daily job evaluates every active policy and records payouts. A policy is never paid twice for the same day. |
| **Review queue** | Missing or implausible readings are never paid. They are queued for human review instead. |
| **Replay a past day** | Pick any day since 2006 to see which policies would have paid. This is a dry run that writes nothing. |
| **Insights** | Trigger rules compared on 20 years of data: missed payouts, extra payouts and cost per policy per year. |
| **Plain-language UI** | First-visit explainer, a "What is basis risk?" card, a guided example and info tooltips. Works on a phone. |

## Key findings

20 years of official IMD data (2006–2025), replayed against 15 sample policies in Hyderabad.

| Finding | Result |
|---|---|
| **Rain is very local.** Take the days on which an 80 mm trigger fired in at least one of two neighbouring 25 km IMD cells. On most of them it fired in only one. | **74 %** of those days (322 of 434) |
| **Same city, same night, different outcome.** IMD rain day of 9 Oct 2022. | **Gachibowli 116 mm (paid ₹300); Madhapur 15 mm (paid nothing)** |
| **A cheaper fix for most misses.** A neighbouring cell also counts, but only once it reaches 100 mm. | Missed payouts **18 → 7** at **~2.3×** the cost |
| **The full fix is expensive.** Any neighbouring cell counts from 80 mm. | Missed payouts **18 → 0** at **~4×** the cost |
| **The data source matters.** Median rain on IMD's heavy-rain PIN-days (2024–2026), IMD vs the ERA5 reanalysis model. | **IMD 84 mm vs ERA5 25 mm** |

**Rule comparison** (20 years × 15 policies):

| Rule | Payout days | Missed | Extra | Cost / policy / year |
|---|---:|---:|---:|---:|
| Flat ₹300 at 80 mm, own cell | 193 | 18 | 70 | ₹193 |
| **Tiered, own cell** (the product) | 193 | 18 | 70 | **₹237** |
| Tiered + neighbour from 100 mm | 347 | 7 | 213 | ₹533 (2.3×) |
| Tiered + any neighbour from 80 mm | 760 | 0 | 619 | ₹946 (4.0×) |
| Local 1-in-5-year threshold | 47 | 94 | 0 | ₹66 |

**How "missed" and "extra" are measured.** There is no real loss data, so each rule is compared with a
yardstick: rain at the exact PIN-code location, interpolated from the four nearest IMD cells (141
yardstick payout days). The results therefore measure **disagreement between measurements, not actual
damage**. See [Limitations](#limitations).

## Screenshots

| Start | Insights |
|---|---|
| ![Start page](docs/screenshots/start.png) | ![Insights page](docs/screenshots/insights.png) |
| **India rain map, 14 Oct 2020** | **Point details: 30 days and a 20-year backtest** |
| ![India rain map on 14 Oct 2020](docs/screenshots/map-india.png) | ![Map with the Hyderabad panel](docs/screenshots/map.png) |

<p align="center">
  <img src="docs/screenshots/phone-hyderabad.png" alt="Hyderabad page on a phone" width="300"><br>
  <em>Mobile layout: the Hyderabad replay</em>
</p>

## Architecture

```mermaid
flowchart LR
  subgraph sources["Free, real data"]
    IMD["IMD gridded rain<br/>0.25°, via imdlib"]
    OM["Open-Meteo<br/>forecast + ERA5 archive"]
  end

  subgraph local["Local: docker compose up"]
    AF["Airflow DAG, daily 06:00 UTC<br/>fetch_weather → validate →<br/>evaluate_policies → refresh_insights"]
    FILES[("IMD file cache<br/>~500 MB, 2006–2025")]
    PG[("PostgreSQL 16<br/>readings · products · policies<br/>payouts · review_queue")]
    API["FastAPI"]
    WEB["React + Vite<br/>MapLibre · Recharts"]
  end

  subgraph hosted["Hosted demo (free tiers)"]
    GHA["GitHub Actions cron<br/>06:00 UTC, same commands"]
    NEON[("Neon Postgres<br/>+ demo_cache")]
    VERCEL["Vercel, one project, Singapore<br/>React build + FastAPI function<br/>(api/index.py, DEMO_MODE=1)"]
  end

  IMD --> AF
  OM --> AF
  AF --> PG
  IMD -. "backfill" .-> FILES
  FILES --> API
  PG <--> API
  API --> WEB

  PG == "app.demo.build + pg_dump<br/>(one-off)" ==> NEON
  IMD --> GHA
  OM --> GHA
  GHA --> NEON
  NEON <--> VERCEL
```

| Layer | Technology |
|---|---|
| API | Python 3.11, FastAPI, Pydantic, SQLAlchemy 2, Alembic |
| Database | PostgreSQL 16 (local), Neon (hosted) |
| Pipeline | Apache Airflow 3 (local), GitHub Actions cron (hosted) |
| Data | IMD gridded rainfall via `imdlib`; Open-Meteo forecast and ERA5 archive APIs |
| Frontend | React, TypeScript, Vite, Tailwind CSS, MapLibre GL JS (OpenFreeMap tiles), Recharts |
| Tests | pytest (86 tests) |
| Runtime | Docker Compose (local); Vercel and Neon free tiers (hosted) |

## Engineering decisions

- **One official source, one definition of a "rain day".** IMD is the only source that triggers
  payouts. A rain day D is IMD's day D: 08:30 IST on D-1 to 08:30 IST on D. Open-Meteo/ERA5 is used only
  for comparison, never to pay.
- **Idempotent by design.** Readings are upserted on `(source, lat, lon, date)`. Payouts and
  review-queue entries are unique on `(policy_id, date)`, enforced by the database. Re-running any
  pipeline step for the same day produces the same end state, which is what makes automatic retries safe.
- **Bad data never pays.** The `validate` step flags missing or out-of-range readings, and
  `evaluate_policies` routes those policy-days to `review_queue` instead of paying.
- **Retries instead of manual work.** IMD often publishes a day late. The Airflow DAG retries with
  exponential backoff (30 min up to 3 h), and the hosted workflow retries four times over an hour.
- **External APIs are never called from the browser.** The frontend only calls `/api/...` on its own
  server. Weather data is fetched in batches by the pipeline, respecting rate limits, and cached in
  Postgres.
- **Airflow locally, GitHub Actions when hosted.** Running Airflow 24/7 in the cloud costs money. The
  hosted demo runs the same commands (`python -m app.pipeline.<step>`) on the same schedule (06:00 UTC =
  11:30 IST) from a GitHub Actions cron against the hosted database.
- **A demo mode that fits free hosting.** The 20-year analysis reads ~500 MB of IMD files, which is too
  large for free hosting. `app.demo.build` runs the same functions locally and stores their results
  (~8 MB) in a `demo_cache` table:
  - backtests and mismatch for all 4,964 IMD land cells,
  - the Hyderabad rule comparison and PIN backtests,
  - rain maps for key days and the last 30 days.

  With `DEMO_MODE=1` the API reads these results instead of computing them, and it is read-only.
  Airflow's `refresh_insights` task keeps the Hyderabad results current.
- **Serverless-sized API.** The hosted API is a single Vercel Python function in the same region as
  the database (Singapore). In demo mode it never imports numpy, pandas or xarray, and a test enforces
  this. That lets it install from a slim ~55 MB dependency list and start quickly.

## Getting started

**Prerequisites:** Docker Desktop.

```bash
docker compose up --build
```

| Service | URL |
|---|---|
| Web app | http://localhost:4000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Airflow UI (no login locally) | http://localhost:8080 |

On start-up the backend applies database migrations and seeds the sample products and policies.

**Load 20 years of history (one-off).** This downloads ~500 MB of IMD files (about an hour) and ERA5
data for the PIN codes (2–3 hours, rate-limited). It can be stopped and resumed safely.

```bash
docker compose exec backend python -m app.pipeline.backfill
```

**Run the daily pipeline.** In the Airflow UI, un-pause `daily_trigger_atlas`. It processes the previous
day at 06:00 UTC. Each step can also be run by hand:

```bash
docker compose exec backend python -m app.pipeline.fetch_weather --date 2026-11-27 --source imd
docker compose exec backend python -m app.pipeline.validate --date 2026-11-27
docker compose exec backend python -m app.pipeline.evaluate_policies --date 2026-11-27
docker compose exec backend python -m app.pipeline.refresh_insights
```

**Run the tests.** They cover:
- trigger evaluation and tiered payouts,
- idempotency and the needs-review path,
- the insights maths,
- the map endpoints and demo mode.

They use a separate `trigger_atlas_test` database, so local data is never touched.

```bash
docker compose exec backend pytest
```

## Hosted demo

The live demo runs entirely on free plans:
- **Vercel:** the website and the API, as one project.
- **Neon:** Postgres.
- **GitHub Actions:** the daily data update.

Step-by-step instructions are in [docs/DEPLOY.md](docs/DEPLOY.md). A 90-second walkthrough script is
in [docs/demo-video-script.md](docs/demo-video-script.md).

## Project structure

```
backend/app/
  pipeline/        fetch_weather, validate, evaluate_policies, refresh_insights, backfill
  insights/        backtest, neighbour mismatch, rule comparison, ERA5 check
                   (api.py = endpoints; compute.py = pandas/xarray maths, loaded on demand)
  maps/            /grid, /weather, /places
  demo/            demo_cache: build, daily refresh, status endpoint
  api.py           policies, payouts, review queue, replay
  payout_rules.py  tier logic (pure function, heavily tested)
  imd_cells.py     IMD grid geometry in plain Python
backend/alembic/   database migrations
backend/tests/     pytest suite
airflow/dags/      the daily DAG
frontend/src/      React pages and components
api/index.py       Vercel entry point for the hosted API
requirements.txt   slim dependencies for the hosted API only
vercel.json        Vercel build, region (sin1) and /api routing
.github/workflows/ the hosted demo's daily pipeline
docs/              deployment guide, demo script, screenshots
```

## Limitations

- **No real loss data.** "Missed" and "extra" payouts compare one measurement with another (the
  interpolated PIN-level yardstick vs each rule's cell value). They measure disagreement, not whether
  anyone actually suffered damage.
- **25 km resolution.** IMD's grid is 0.25° (~25–28 km). Several PIN codes share a cell and always
  receive the same value, and a cloudburst smaller than a cell is averaged away. The yardstick is built
  from the same cells, so it shares this blind spot.
- **Fictional policies.** Policyholders are fictional; their PIN codes are real. The 80 / 120 / 150 mm
  tiers are illustrative and sit around IMD's "heavy" and "very heavy" rain bands. This is not a priced
  or filed product, and "cost per policy per year" excludes expenses, capital and margin.
- **Small ERA5 sample.** The IMD-vs-ERA5 comparison covers 2024–2026 and only a handful of heavy-rain
  PIN-days, so the 84 vs 25 mm gap is illustrative rather than statistically robust. The two sources
  also define the day differently (08:30–08:30 IST vs midnight–midnight).
- **Provisional recent data.** Recent days come from IMD's real-time files, which may later be revised
  in the yearly archive.
- **Demo-mode scope.** The hosted demo keeps old rain maps only for key days and answers map backtests
  at the 80 mm trigger only. Everything else requires the local setup.

## Roadmap

- **Satellite rainfall as a second opinion.** Add CHIRPS (~5 km) and GPM IMERG (~10 km, near real
  time). These would test whether a finer grid reduces the 74 % neighbour mismatch, and cross-check IMD
  where rain gauges are sparse.
- **More perils: drought and heat.** The same engine, with a different index:
  - *Drought:* monsoon-season rainfall compared with the local normal (e.g. pay if June–September rain
    is below 60 % of the 20-year average). The required IMD history is already available.
  - *Heat:* days whose **maximum** temperature crosses a heatwave level. IMD's criteria are ≥ 40 °C and
    ≥ 4.5 °C above normal, or ≥ 45 °C outright. This needs daily maximum temperature (IMD's gridded
    data or Open-Meteo's `temperature_2m_max`). The daily *mean* stored today would understate heat.
- **Roll the analysis window forward automatically.** When IMD publishes a new yearly archive, the DAG
  should move the 20-year window and rebuild the per-cell demo cache.
- **Review-queue alerting**, e.g. an email when a policy-day needs a human decision.
- **A proper return-period fit** (e.g. GEV) in place of the simple "4th-largest of 20 yearly maxima"
  threshold.

## Data sources and attribution

- **Rainfall:** India Meteorological Department (IMD), gridded daily rainfall at 0.25°, accessed with
  [imdlib](https://pypi.org/project/imdlib/). Used for research and education under IMD's terms.
- **Temperature, cloud cover and ERA5 rainfall:** [Open-Meteo](https://open-meteo.com/) forecast and
  historical weather APIs (CC BY 4.0). The free API is for non-commercial use, which this project is.
- **Map tiles:** [OpenFreeMap](https://openfreemap.org/), with data © OpenStreetMap contributors.
- **India boundary:** Survey of India outline, via [DataMeet](https://github.com/datameet/maps).
- **PIN-code locations:** India Post's All India Pincode Directory (published on data.gov.in), via a
  public mirror.
