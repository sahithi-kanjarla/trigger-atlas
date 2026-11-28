"""Response shapes of the map endpoints (shown at http://localhost:8000/docs)."""
from datetime import date

from pydantic import BaseModel


class GridOut(BaseModel):
    layer: str          # rain | temp | cloud
    date: date
    unit: str
    source: str         # imd | open_meteo
    data_from: str      # postgres | imd_files | demo_cache
    day_definition: str
    # values[i][j] is the value at lat = lat0 + i*step, lon = lon0 + j*step; null = no data.
    lat0: float
    lon0: float
    step: float
    values: list[list[float | None]]
    min: float | None
    max: float | None


class RainDay(BaseModel):
    date: date
    rain_mm: float | None
    data_from: str | None  # None = no data for that day


class SelectedDay(BaseModel):
    date: date
    rain_mm: float | None
    temp_c: float | None   # from the nearest Open-Meteo grid point, if stored for that day
    cloud_pct: float | None
    trigger_mm: float
    trigger_fired: bool


class WeatherOut(BaseModel):
    lat: float
    lon: float
    days: int
    selected: SelectedDay
    rain: list[RainDay]  # oldest first, ending on the selected day
    note: str


class Place(BaseModel):
    name: str
    state: str | None
    district: str | None
    lat: float
    lon: float
