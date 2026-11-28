"""Pre-compute everything the hosted demo needs from the IMD files, into demo_cache.

Run it on your PC (where the ~500 MB of IMD files are cached), inside the backend container:
    docker compose exec backend python -m app.demo.build

It fills the demo_cache table of YOUR LOCAL database. Then you copy the whole local
database to the hosted one (docs/DEPLOY.md, step 4). It uses the same functions as
the live endpoints, so the demo shows exactly the numbers you see locally.

What it stores (all from real IMD data):
- backtest:<i>:<j>  and  mismatch:<i>:<j>  for every IMD land cell (~4,900 cells):
  what the map's click panel shows, at the 80 mm trigger.
- mismatch:area and rules_compare: the Hyderabad numbers on the Insights page.
- rain_day:<date>: the full rain map for each key day and the 30 days before it
  (for the 30-day chart), plus the last 30 days.
Takes a few minutes. Safe to re-run: every key is overwritten (upsert).
"""
import logging
from datetime import date, timedelta

from app.db import SessionLocal
from app.demo import store
from app.insights import imd_grid
from app.insights.api import _compute_rules_compare, get_mismatch, mismatch_answer
from app.insights.backtest import backtest
from app.insights.rules import NEIGHBOUR_LEVELS_MM
from app.maps import sources
from app.pipeline import imd
from app.seed import TIERED_TIERS

THRESHOLD_MM = 80.0
ROWS_PER_STRIP = 8  # read the grid 8 rows at a time (+1 row each side): ~80 MB in memory

log = logging.getLogger(__name__)


def build_cells(session) -> int:
    """Backtest and neighbour mismatch for every IMD cell that has data."""
    cells = 0
    for i0 in range(0, imd_grid.NLAT, ROWS_PER_STRIP):
        i1 = min(i0 + ROWS_PER_STRIP, imd_grid.NLAT) - 1
        # One extra row above and below, so every cell's 3 x 3 neighbourhood is inside.
        top, bottom = max(i0 - 1, 0), min(i1 + 1, imd_grid.NLAT - 1)
        strip = imd_grid.read_box(top, bottom, 0, imd_grid.NLON - 1)
        items = {}
        for i in range(i0, i1 + 1):
            for j in range(imd_grid.NLON):
                lat, lon = imd_grid.cell_centre(i, j)
                rain = strip.sel(lat=lat, lon=lon).to_series()
                if not imd_grid.has_data(rain):
                    continue  # sea or outside India: the endpoint answers "no data"
                items[store.backtest_key(i, j)] = backtest(rain, TIERED_TIERS, threshold_mm=THRESHOLD_MM)
                # Same 3 x 3 box as imd_grid.box_around(lat, lon, radius=1).
                box = strip.isel(lat=slice(max(i - 1, 0) - top, min(i + 1, imd_grid.NLAT - 1) - top + 1),
                                 lon=slice(max(j - 1, 0), min(j + 1, imd_grid.NLON - 1) + 1))
                items[store.mismatch_key(i, j)] = mismatch_answer(box, [(lat, lon)], THRESHOLD_MM, area="")
        store.put(session, items)
        cells += len(items) // 2
        log.info("Rows %d-%d done (%d cells so far)", i0, i1, cells)
    return cells


def build_hyderabad(session) -> None:
    """The two Insights-page answers that need the IMD files."""
    store.put(session, {
        store.AREA_MISMATCH_KEY: get_mismatch(lat=None, lon=None, threshold=THRESHOLD_MM, session=session),
        store.RULES_COMPARE_KEY: _compute_rules_compare(session, NEIGHBOUR_LEVELS_MM),
    })


def build_rain_days(session, today: date) -> int:
    """Full rain maps for the key days (and the 30 days before each) and the last 30 days."""
    saved = 0
    for day in sorted(store.kept_rain_days(today)):
        rain = sources._file_day(sources._cache_dir(), day)
        if rain is None and day.year > imd_grid.LAST_YEAR:
            # A recent day we haven't downloaded yet: fetch IMD's small daily file.
            try:
                imd.load_rain(day, day, realtime=True)
                sources._file_day.cache_clear()  # it remembered "no file" for this day
                rain = sources._file_day(sources._cache_dir(), day)
            except Exception as e:  # not published yet, or the IMD server is down
                log.warning("No IMD file for %s (%s); skipped", day, e)
        if rain is None:
            continue
        store.put(session, {store.rain_day_key(day): store.grid_to_json(rain)})
        saved += 1
    store.prune_rain_days(session, today)
    return saved


def main() -> None:
    # The newest IMD day is usually yesterday (IMD's day ends 08:30 IST), like the pipeline's day.
    today = date.today() - timedelta(days=1)
    with SessionLocal() as session:
        log.info("Rain maps: %d days saved", build_rain_days(session, today))
        build_hyderabad(session)
        log.info("Hyderabad rule comparison and mismatch saved")
        log.info("Map click panel: %d cells saved", build_cells(session))


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    main()
