# Trigger Atlas

A weather-insurance engine that automatically pays people when heavy rain hits, tested on 20 years of
real Indian rainfall.

**Live demo:** `https://<your-project>.vercel.app` (coming soon)

**Demo video:** `https://<demo-video-link>` (coming soon)

> Weather data is real. Policies are fictional samples. No real money moves.

## What is this?

When heavy rain floods a city, delivery riders, auto drivers and street vendors lose a day's income.
Weather-index insurance helps. You pay a small premium. If official rain measurements in your area
cross a set level (say 80 mm in a day), you are paid automatically. No claim forms, no inspector,
money in days.

The catch: rain is very local, but measurements cover big areas (about 25 km). So one person can be
flooded and get nothing, while someone 5 km away gets paid. Insurers call this gap "basis risk".

Trigger Atlas is a small working version of such a system for Hyderabad. It reads official IMD
rainfall every day, checks sample policies and records payouts automatically. It then replays 20 years
of real rain to measure how often that "wrong area" problem happens, and tests a fairer payout rule.

| Start page | Comparing payout rules |
|---|---|
| ![Start page](docs/screenshots/start.png) | ![Insights page](docs/screenshots/insights.png) |
| **Rain across India, 14 Oct 2020** | **One place: last 30 days and 20 years** |
| ![India rain map on 14 Oct 2020](docs/screenshots/map-india.png) | ![Map with the Hyderabad panel](docs/screenshots/map.png) |

## How it works

1. **Fetch the rain.** Every morning, download yesterday's official IMD rainfall.
2. **Check the data.** Missing or impossible values are never paid. They go to a "needs review" list.
3. **Check every policy.** Compare each policy's rain with its levels (80 mm → ₹300, 120 mm → ₹600,
   150 mm+ → ₹1,000) and record the payout. A policy is never paid twice for the same day.
4. **Learn from history.** Replay 20 years of rain to see who would have been paid, and who missed out.

```mermaid
flowchart LR
  IMD["IMD rainfall<br/>(official, daily)"] --> AF["Daily pipeline<br/>(Airflow)"]
  AF --> PG[("PostgreSQL")]
  PG --> API["FastAPI"]
  API --> WEB["Website<br/>(React map)"]
```

## What I found

- **Rain is very local.** On 74% of heavy-rain days, only one of two neighbouring areas crossed 80 mm.
- **Same city, same night, different result.** On 9 Oct 2022, Gachibowli got 116 mm (paid ₹300) and
  Madhapur got 15 mm (paid nothing).
- **A fairer rule.** Also paying when a neighbouring area reaches 100 mm cut missed payouts from 18 to 7,
  at about 2.3× the cost. Counting any neighbour from 80 mm costs about 4×.

## Tech stack

Python 3.11, FastAPI, PostgreSQL 16, SQLAlchemy, Alembic, Apache Airflow, React + TypeScript,
MapLibre, Docker Compose, pytest.

## Run it locally

You only need Docker Desktop.

```bash
docker compose up --build                                  # start everything, open localhost:4000
docker compose exec backend python -m app.pipeline.backfill # load 20 years of rain (one-off, ~1 hour)
docker compose exec backend pytest                         # run the tests
```

To host it for free, see [docs/DEPLOY.md](docs/DEPLOY.md).

## Limitations

- **No real loss data.** The analysis compares measurements with each other, not with actual damage.
- **25 km areas.** Nearby PIN codes share one measurement, so a very local storm can be missed.
- **Fictional policies.** The people and policies are made up. The PIN codes and the rain are real.

---

<details>
<summary><b>Engineering decisions</b></summary>

- **One official source, one definition of a "rain day".** IMD is the only source that triggers
  payouts. A rain day D is IMD's day D: 08:30 IST on D-1 to 08:30 IST on D. Open-Meteo/ERA5 is used only
  for comparison, never to pay.
- **Idempotent by design.** Readings are upserted on `(source, lat, lon, date)`. Payouts and
  review-queue entries are unique on `(policy_id, date)`, enforced by the database. Re-running any
  pipeline step for the same day produces the same end state, which makes automatic retries safe.
- **Bad data never pays.** The `validate` step flags missing or out-of-range readings, and
  `evaluate_policies` routes those policy-days to `review_queue` instead of paying.
- **Retries instead of manual work.** IMD often publishes a day late. The Airflow DAG retries with
  exponential backoff (30 min up to 3 h), and the hosted workflow retries four times over an hour.
- **External APIs are never called from the browser.** The frontend only calls its own `/api/...`.
  Weather data is fetched in batches by the pipeline, respecting rate limits, and cached in Postgres.
- **Airflow locally, GitHub Actions when hosted.** Running Airflow 24/7 in the cloud costs money. The
  hosted demo runs the same commands (`python -m app.pipeline.<step>`) on the same schedule (06:00 UTC =
  11:30 IST) from a GitHub Actions cron.
- **A demo mode that fits free hosting.** The 20-year analysis reads ~500 MB of IMD files, too large for
  free hosting. `app.demo.build` runs the same functions locally and stores their results (~8 MB) in a
  `demo_cache` table. With `DEMO_MODE=1` the API reads these results instead and is read-only.
- **Serverless-sized API.** The hosted API is one Vercel Python function in the same region as the
  database (Singapore). In demo mode it never imports numpy, pandas or xarray (a test enforces this), so
  it installs from a slim dependency list and starts quickly.

</details>

<details>
<summary><b>Full rule comparison (20 years × 15 policies)</b></summary>

| Rule | Payout days | Missed | Extra | Cost / policy / year |
|---|---:|---:|---:|---:|
| Flat ₹300 at 80 mm, own area | 193 | 18 | 70 | ₹193 |
| **Tiered, own area** (the product) | 193 | 18 | 70 | **₹237** |
| Tiered + neighbour from 100 mm | 347 | 7 | 213 | ₹533 (2.3×) |
| Tiered + any neighbour from 80 mm | 760 | 0 | 619 | ₹946 (4.0×) |
| Local 1-in-5-year level | 47 | 94 | 0 | ₹66 |

**How "missed" and "extra" are measured.** There is no real loss data, so each rule is compared with a
yardstick: rain at the exact PIN-code location, interpolated from the four nearest IMD cells (141
yardstick payout days). The results measure disagreement between measurements, not actual damage.

The 74% figure: of the 434 days on which an 80 mm trigger fired in at least one of two neighbouring
IMD cells, 322 fired in only one. Separately, median rain on IMD's heavy-rain PIN-days (2024–2026) was
84 mm in IMD but 25 mm in the ERA5 model, so the choice of data source matters a lot.

</details>

<details>
<summary><b>Pipeline commands, tests and services</b></summary>

| Service | Address |
|---|---|
| Website | localhost:4000 |
| API docs (Swagger) | localhost:8000/docs |
| Airflow UI | localhost:8080 |

On start-up the backend applies database migrations and seeds the sample products and policies. The
backfill also loads ERA5 data for the PIN codes (2–3 hours, rate-limited) and can be stopped and resumed
safely.

In the Airflow UI, un-pause `daily_trigger_atlas`. It processes the previous day at 06:00 UTC. Each step
can also be run by hand:

```bash
docker compose exec backend python -m app.pipeline.fetch_weather --date 2026-11-27 --source imd
docker compose exec backend python -m app.pipeline.validate --date 2026-11-27
docker compose exec backend python -m app.pipeline.evaluate_policies --date 2026-11-27
docker compose exec backend python -m app.pipeline.refresh_insights
```

The 86 pytest tests cover trigger evaluation, tiered payouts, idempotency, the needs-review path, the
insights maths, the map endpoints and demo mode. They use a separate `trigger_atlas_test` database.

</details>

<details>
<summary><b>Project structure</b></summary>

```
backend/app/
  pipeline/        fetch_weather, validate, evaluate_policies, refresh_insights, backfill
  insights/        backtest, neighbour mismatch, rule comparison, ERA5 check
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
vercel.json        Vercel build, region (sin1) and /api routing
.github/workflows/ the hosted demo's daily pipeline
docs/              deployment guide, demo script, screenshots
```

</details>

<details>
<summary><b>Roadmap</b></summary>

- **Satellite rainfall as a second opinion.** Add CHIRPS (~5 km) and GPM IMERG (~10 km) to test whether
  a finer grid reduces the 74% neighbour mismatch.
- **More perils: drought and heat.** Same engine, different index: monsoon rain below 60% of normal, or
  daily maximum temperature above IMD's heatwave levels.
- **Roll the 20-year window forward automatically** when IMD publishes a new yearly archive.
- **Review-queue alerting**, e.g. an email when a policy-day needs a human decision.
- **A proper return-period fit** (e.g. GEV) instead of the simple "4th-largest of 20 yearly maxima".

</details>

<details>
<summary><b>Data sources and attribution</b></summary>

- **Rainfall:** India Meteorological Department (IMD), gridded daily rainfall at 0.25°, accessed with
  the `imdlib` Python package. Used for research and education under IMD's terms.
- **Temperature, cloud cover and ERA5 rainfall:** Open-Meteo forecast and historical weather APIs
  (CC BY 4.0), used non-commercially.
- **Map tiles:** OpenFreeMap, with data © OpenStreetMap contributors.
- **India boundary:** Survey of India outline, via DataMeet.
- **PIN-code locations:** India Post's All India Pincode Directory (data.gov.in).

</details>
