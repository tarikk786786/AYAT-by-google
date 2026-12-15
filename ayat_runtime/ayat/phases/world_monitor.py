"""Public world feeds for the Studio display, with per-source freshness."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import json
import logging
import math
import threading
import time
from urllib.parse import urlencode, urlsplit
from urllib.request import OpenerDirector, Request
from xml.etree import ElementTree


LOGGER = logging.getLogger(__name__)

CITIES = (
    ("Bhubaneswar", 20.296, 85.824),
    ("London", 51.507, -0.128),
    ("New York", 40.713, -74.006),
    ("Tokyo", 35.677, 139.650),
    ("Sydney", -33.869, 151.209),
)
WEATHER_QUERY = urlencode({
    "latitude": ",".join(str(lat) for _, lat, _ in CITIES),
    "longitude": ",".join(str(lon) for _, _, lon in CITIES),
    "current": "temperature_2m,wind_speed_10m",
    "timeformat": "unixtime",
})


def _timestamp(value):
    if isinstance(value, (int, float)):
        value = datetime.fromtimestamp(value, timezone.utc)
    elif isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not isinstance(value, datetime) or value.tzinfo is None:
        raise ValueError("Timestamp missing its timezone")
    return value.astimezone(timezone.utc).isoformat()


def _position(coordinates):
    longitude, latitude = coordinates[:2]
    if not (-180 <= longitude <= 180 and -90 <= latitude <= 90):
        raise ValueError("Invalid position")
    return {"latitude": latitude, "longitude": longitude}


def _https_url(value, allowed_hosts):
    parsed = urlsplit(value)
    if parsed.scheme != "https" or parsed.hostname not in allowed_hosts or parsed.username is not None:
        raise ValueError("Invalid source link")
    return value


def _earthquake(row):
    props = row["properties"]
    if row["geometry"]["type"] != "Point" or props.get("type") not in ("earthquake", None):
        raise ValueError("Not an earthquake location")
    return {
        "id": row["id"],
        "title": str(props["place"] or props["title"])[:200],
        "detail": f"M{float(props['mag']):.1f}",
        "at": _timestamp(props["time"] / 1000),
        "url": _https_url(props["url"], {"earthquake.usgs.gov"}),
        **_position(row["geometry"]["coordinates"]),
    }


def _natural_event(row):
    point = max((item for item in row["geometry"] if item["type"] == "Point"), key=lambda item: item["date"])
    return {
        "id": row["id"],
        "title": str(row["title"])[:200],
        "detail": ", ".join(item["title"] for item in row["categories"])[:120],
        "at": _timestamp(point["date"]),
        "url": _https_url(row["link"], {"eonet.gsfc.nasa.gov"}),
        **_position(point["coordinates"]),
    }


def _headline(row):
    url = _https_url(row.findtext("link") or "", {"www.bbc.com", "www.bbc.co.uk", "bbc.com", "bbc.co.uk"})
    title = (row.findtext("title") or "").strip()
    if not title:
        raise ValueError("Missing title")
    return {
        "id": url,
        "title": title[:220],
        "at": _timestamp(parsedate_to_datetime(row.findtext("pubDate") or "")),
        "url": url,
    }


def _weather(city_row):
    (name, lat, lon), row = city_row
    current = row["current"]
    temp = float(current["temperature_2m"])
    wind = float(current["wind_speed_10m"])
    if not math.isfinite(temp) or not math.isfinite(wind):
        raise ValueError("Current conditions unavailable")
    return {
        "id": name,
        "title": name,
        "detail": f"{temp:.0f} °C · Wind {wind:.0f} km/h",
        "at": _timestamp(current["time"]),
        "url": "https://open-meteo.com/",
        "latitude": lat,
        "longitude": lon,
    }


def _selected(rows, normalize, limit):
    if not isinstance(rows, (list, tuple)):
        raise ValueError("Unexpected feed structure")
    items = []
    for row in rows:
        try:
            items.append(normalize(row))
        except (AttributeError, IndexError, KeyError, OverflowError, TypeError, ValueError):
            continue
    if rows and not items:
        raise ValueError("Feed contains no usable records")
    return sorted(items, key=lambda item: item["at"], reverse=True)[:limit]


def _weather_rows(data):
    if not isinstance(data, list) or len(data) != len(CITIES):
        raise ValueError("Unexpected forecast response")
    return list(zip(CITIES, data))


def _rss_rows(raw):
    upper = raw.upper()
    if b"<!DOCTYPE" in upper or b"<!ENTITY" in upper:
        raise ValueError("RSS declarations are unsupported")
    channel = ElementTree.fromstring(raw).find("channel")
    if channel is None:
        raise ValueError("Missing RSS channel")
    return channel.findall("item")


class WorldMonitor:
    REFRESH_SECONDS = 300
    FEEDS = {
        "earthquakes": ("USGS", "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson",
                        lambda raw: _selected(json.loads(raw)["features"], _earthquake, 20)),
        "natural": ("NASA EONET", "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=50",
                    lambda raw: _selected(json.loads(raw)["events"], _natural_event, 20)),
        "weather": ("Open-Meteo", "https://api.open-meteo.com/v1/forecast?" + WEATHER_QUERY,
                    lambda raw: _selected(_weather_rows(json.loads(raw)), _weather, len(CITIES))),
        "headlines": ("BBC News", "https://feeds.bbci.co.uk/news/world/rss.xml",
                      lambda raw: _selected(_rss_rows(raw), _headline, 6)),
    }

    def __init__(self, opener: OpenerDirector):
        self._opener = opener
        self._lock = threading.Lock()
        self._next_refresh = 0.0
        self._feeds = {}
        self._checked_at = None

    def _fetch(self, spec):
        key, (provider, url, decode) = spec
        try:
            request = Request(url, headers={"User-Agent": "AYAT Studio World Monitor/1.0"})
            with self._opener.open(request, timeout=12) as response:
                raw = response.read(1048577)
            if len(raw) > 1048576:
                raise ValueError("Feed exceeded size limit")
            return key, {"provider": provider, "status": "updated", "items": decode(raw),
                         "updatedAt": datetime.now(timezone.utc).isoformat()}
        except (AttributeError, ElementTree.ParseError, KeyError, OSError, TypeError, ValueError) as exc:
            LOGGER.info("World Monitor feed %s unavailable (%s)", provider, type(exc).__name__)
            previous = self._feeds.get(key)
            if previous and previous["updatedAt"]:
                return key, {**previous, "status": "cached"}
            return key, {"provider": provider, "status": "unavailable", "items": [], "updatedAt": None}

    def snapshot(self):
        with self._lock:
            if time.monotonic() >= self._next_refresh:
                with ThreadPoolExecutor(max_workers=len(self.FEEDS), thread_name_prefix="ayat-world") as executor:
                    self._feeds = dict(executor.map(self._fetch, self.FEEDS.items()))
                self._next_refresh = time.monotonic() + self.REFRESH_SECONDS
                self._checked_at = datetime.now(timezone.utc).isoformat()
            return {"ok": True, "checkedAt": self._checked_at, "feeds": self._feeds}
