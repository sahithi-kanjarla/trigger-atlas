# Trigger Atlas

**A working rain-insurance engine for India, built on 20 years of real IMD rainfall, and an honest look at who it fails.**

Parametric (weather-index) insurance pays a fixed amount automatically when a measurement crosses a
threshold: "₹300 if rain at your location is above 80 mm in a day". There's no claim form and no
surveyor. Trigger Atlas is a small version of that system. An India-wide rainfall map lets you check any
place against a trigger. A Hyderabad payout engine runs every day on official IMD data, records
tiered payouts idempotently and sends bad data to a review queue instead of paying. You can replay any
day since 2006. Finally, a 20-year analysis of **basis risk**, the gap between what the measurement says
and what a person actually experienced, compares trigger rules on missed payouts versus cost. Python,
FastAPI, PostgreSQL, Airflow, React.

**Live demo:** `https://<your-project>.vercel.app` *(replace after deploying, see [docs/DEPLOY.md](docs/DEPLOY.md))*

> Weather data is real. Policies are fictional samples. No real money moves.

<p>
  <img src="docs/screenshots/hyderabad-flood-replay.png" alt="Hyderabad flood replay: on 14 Oct 2020, 190 mm fell and all 15 sample policies would have paid ₹11,500" width="100%">
</p>

| Start | Insights |
|---|---|
| ![Start page](docs/screenshots/start.png) | ![Insights page](docs/screenshots/insights.png) |
| **Map: India on 14 Oct 2020** | **Map: one spot, 30 days, 20 years** |
| ![India rain map on 14 Oct 2020](docs/screenshots/map-india.png) | ![Map with the Hyderabad panel](docs/screenshots/map.png) |

<img src="docs/screenshots/phone-hyderabad.png" alt="Hyderabad page on a phone" width="260" align="right">

**On a phone** (right): the same Hyderabad replay, single column.

- **Map**: real zoomable map of India (MapLibre + OpenFreeMap) with rain, temperature and cloud layers as a
  smooth overlay. Search a city or tap anywhere for that day's values, a 30-day rain chart with the
  trigger line, a 20-year "would this have paid?" backtest and a neighbour-mismatch score.
- **Hyderabad**: 15 sample policies on real PIN codes. A daily job pays 80 mm → ₹300, 120 mm → ₹600 and
  150 mm+ → ₹1,000. It pays at most once per policy per day, and missing or implausible data goes to review.
- **Replay**: pick any day since 2006 to see who would have been paid (a dry run that writes nothing).
- **Insights**: trigger rules compared on 20 years of real data.

<br clear="right">

## Key findings (2006–2025, 15 sample policies, real IMD data)

| Finding | Number |
|---|---|
| **Rain is very local.** Around the Hyderabad policies, of all days an 80 mm trigger fired in at least one of two neighbouring 25 km IMD cells, it fired in **only one** on | **74 %** of days (322 of 434) |
| **Same city, same night, different answer.** IMD day 9 Oct 2022 | **Gachibowli 116 mm (paid ₹300) vs Madhapur 15 mm (paid nothing)** |
| **A cheap fix for most misses.** Counting a neighbouring cell only when it reaches **100 mm** | missed payouts **18 → 7** at **~2.3×** the cost |
| …versus counting any neighbour from 80 mm | 18 → 0 missed, but **~4×** the cost |
| **The data source matters.** On IMD's heavy-rain PIN-days (2024–2026), the ERA5 reanalysis model said | **IMD 84 mm vs ERA5 25 mm** (medians) |

The full rule table (20 years x 15 policies):

| Rule | Payout days | Missed | Extra | Cost / policy / year |
|---|---:|---:|---:|---:|
| Flat ₹300 at 80 mm, own cell | 193 | 18 | 70 | ₹193 |
| **Tiered, own cell** (the product) | 193 | 18 | 70 | **₹237** |
| Tiered + neighbour from 100 mm | 347 | 7 | 213 | ₹533 (2.3×) |
| Tiered + any neighbour from 80 mm | 760 | 0 | 619 | ₹946 (4.0×) |
| Local 1-in-5-year threshold | 47 | 94 | 0 | ₹66 |

"Missed" and "extra" are measured against a yardstick: rain at the exact PIN-code location, interpolated
from the four nearest IMD cells (141 yardstick payout days). They measure **disagreement between
measurements, not actual damage**. See [Limitations](#limitations).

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

- **One rule for "rain day":** IMD is the official payout source. A policy's rain day D is IMD's day D:
  08:30 IST on D-1 to 08:30 IST on D. Open-Meteo/ERA5 is used only for comparison, never to pay.
- **Idempotent by design:** readings are upserted on `(source, lat, lon, date)`, and payouts are unique
  on `(policy_id, date)`. Re-running any pipeline step for the same day gives the same end state, which
  is what makes Airflow's automatic retries safe.
- **Bad data never pays:** `validate` flags missing or out-of-range readings, and `evaluate_policies`
  sends those policy-days to `review_queue`.
- **The browser never calls outside APIs:** the frontend only calls `/api/...` on our own server, and
  external data is fetched by the pipeline and cached in Postgres.

### Airflow locally, GitHub Actions in the hosted demo

Locally, **Airflow** (`airflow/dags/daily_trigger_atlas.py`) runs the daily pipeline with retries and
backoff. Keeping Airflow running 24/7 in the cloud costs money, so the hosted demo uses a **GitHub
Actions cron** (`.github/workflows/daily-pipeline.yml`). It runs at the same time (06:00 UTC = 11:30 IST,
after IMD's day closes) and runs **the exact same commands** (`python -m app.pipeline.<step>`) against
the hosted database. Locally, the DAG's last task, `refresh_insights`, recomputes the rule comparison,
the area mismatch and the PIN backtests into `demo_cache`, so the next copy to the hosted database
carries fresh numbers. The hosted job has no IMD yearly files, so its last step is instead
`app.demo.refresh`, which records when it ran and prunes old map data so the free database stays small.

### Demo mode

The 20-year analysis reads IMD's yearly files (~500 MB), which are too big for a free host.
`python -m app.demo.build` runs the **same functions** locally and stores their answers in a
`demo_cache` table. It covers the backtest and mismatch for all 4,964 IMD land cells, the Hyderabad rule
comparison and PIN backtests, and full rain maps for the key days (14 Oct 2020, 9 Oct 2022, 1 Sep 2024)
and the last 30 days. That adds about 8 MB. With `DEMO_MODE=1`, the insights endpoints read those
answers instead of computing, and the public API is read-only. Policies, payouts, PIN-code readings and
replays live in Postgres and work fully in the demo.

**Serverless-sized.** The hosted API is one Vercel Python function (`api/index.py`), in the same region
as the database (Singapore). The maths that needs pandas/xarray lives in `insights/compute.py`. It is
imported only when something is really computed, and the map code uses plain Python lists (numpy is
loaded only to read an IMD file). So in demo mode the API never loads numpy, pandas or xarray (a test
checks this), and it installs from a slim `requirements.txt` of ~55 MB instead of the full one.

## Run it locally

Needs Docker Desktop.

```bash
docker compose up --build
```

| What | Where |
|---|---|
| The app | http://localhost:4000 |
| API docs (Swagger) | http://localhost:8000/docs |
| Airflow UI (no login locally) | http://localhost:8080 |

The backend applies migrations and seeds the sample products and policies on start. To load the
20 years of history, run the backfill once. It downloads ~500 MB of IMD files (about an hour) and ERA5
for the PIN codes (2–3 hours, rate-limited). It can be stopped and resumed:

```bash
docker compose exec backend python -m app.pipeline.backfill
```

Then, in Airflow, un-pause `daily_trigger_atlas`. It processes yesterday every day at 06:00 UTC. Any
step can also be run by hand:

```bash
docker compose exec backend python -m app.pipeline.fetch_weather --date 2026-11-27 --source imd
docker compose exec backend python -m app.pipeline.validate --date 2026-11-27
docker compose exec backend python -m app.pipeline.evaluate_policies --date 2026-11-27
```

**Tests** (pytest; trigger evaluation, tiered payouts, idempotency, the needs-review path, the
insights maths, the map endpoints and demo mode). They use a separate `trigger_atlas_test` database:

```bash
docker compose exec backend pytest
```

**Hosted demo:** step-by-step in [docs/DEPLOY.md](docs/DEPLOY.md).

## Project layout

```
backend/app/
  pipeline/    fetch_weather, validate, evaluate_policies, refresh_insights, backfill
  insights/    backtest, neighbour mismatch, rule comparison, IMD file reader, ERA5 check
               (api.py = endpoints; compute.py = the pandas/xarray maths, loaded only when needed)
  imd_cells.py the IMD grid's shape and the point -> cell rule, in plain Python
  maps/        /grid, /weather, /places
  demo/        demo_cache: build (local, once), refresh (daily), status endpoint
  api.py       policies, payouts, review queue, replay
  payout_rules.py   the tier logic (pure function, heavily tested)
backend/alembic/    database migrations
backend/tests/      pytest
airflow/dags/       the daily DAG
frontend/src/       React pages and components
.github/workflows/  the hosted demo's daily job
api/index.py        Vercel entry point for the hosted API (requirements.txt = its slim deps)
vercel.json         Vercel build, region (sin1) and /api routing
```

## Limitations

- **No real loss data.** "Missed" and "extra" payouts compare one measurement with another (the PIN-level
  interpolated yardstick vs each rule's cell value). They measure disagreement between measurements, not
  whether anyone actually suffered damage.
- **25 km areas.** IMD's grid is 0.25° (~25–28 km). Several PIN codes share a cell and always get the same
  number, and a cloudburst smaller than a cell is averaged away. The yardstick is built from the same
  cells, so it can't see that either.
- **Fictional policies.** The 15 policyholders are fictional; their PIN codes are real. The 80 / 120 /
  150 mm tiers are illustrative (they sit around IMD's own "heavy" and "very heavy" rain bands), not a
  priced or filed product. "Cost per policy per year" ignores expenses, capital and margin.
- **Small ERA5 sample.** The IMD-vs-ERA5 comparison covers 2024–2026 and only a handful of heavy-rain
  PIN-days, so the 84 vs 25 mm gap is an illustration rather than a statistic. The two sources' days also
  cover different 24-hour windows (08:30–08:30 IST vs midnight–midnight).
- **Provisional recent data.** Recent IMD days come from IMD's real-time files, which IMD may later revise
  in its yearly archive.
- **Data licences.** Open-Meteo's free API is for non-commercial use, which this portfolio project is.
  IMD data is used under its terms for research and education.
- **Demo mode** keeps old rain maps only for key days and answers the map's backtest at the 80 mm trigger
  only. Everything else needs the local setup.

## What I would do next

- **Satellite rainfall as a second opinion:** add CHIRPS (~5 km) and GPM IMERG (~10 km, near real time) to
  test whether a finer grid really reduces the 74 % neighbour mismatch, and to cross-check IMD where rain
  gauges are sparse.
- **More perils: drought and heat.** Same engine, different index:
  - *Drought:* cumulative rain over the monsoon season compared with that place's normal (e.g. pay if
    June–September rain is below 60 % of the 20-year average). The IMD history needed is already here.
  - *Heat:* days whose **maximum** temperature crosses a heatwave level. IMD's criteria are ≥ 40 °C with
    ≥ 4.5 °C above normal, or ≥ 45 °C outright. That needs daily *max* temperature (e.g. IMD's gridded
    max-temperature data, or Open-Meteo's `temperature_2m_max`), because today we store only the daily
    *mean*, which would understate heat badly.
- **Roll the 20 years forward automatically:** when IMD publishes a new yearly archive, the DAG could
  move the analysis window and rebuild the per-cell demo cache, instead of that being a manual
  once-a-year step.
- Alerting on the review queue (e.g. email when a policy-day needs a human).
- A proper return-period fit (e.g. GEV) instead of the simple "4th-largest of 20 yearly maxima" threshold.
