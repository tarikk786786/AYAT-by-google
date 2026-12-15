import json
import unittest
from unittest.mock import Mock, patch

from ayat.phases.world_monitor import WorldMonitor


class WorldMonitorTests(unittest.TestCase):
    def test_valid_feed_is_cached_and_retained_when_provider_fails(self):
        raw = {"features": [{
            "id": "fixture",
            "properties": {
                "place": "Reference location",
                "mag": 4.3,
                "time": 1_750_000_000_000,
                "url": "https://earthquake.usgs.gov/earthquakes/eventpage/fixture",
            },
            "geometry": {"type": "Point", "coordinates": [85, 20, 10]},
        }]}
        response = Mock()
        response.read.return_value = json.dumps(raw).encode()
        opener = Mock()
        opener.open.return_value.__enter__ = Mock(return_value=response)
        opener.open.return_value.__exit__ = Mock(return_value=False)
        monitor = WorldMonitor(opener)
        monitor.FEEDS = {"earthquakes": monitor.FEEDS["earthquakes"]}

        first = monitor.snapshot()["feeds"]["earthquakes"]
        self.assertEqual(first["status"], "updated")
        self.assertEqual(first["items"][0]["longitude"], 85)
        self.assertEqual(first["items"][0]["latitude"], 20)
        self.assertEqual(monitor.snapshot()["feeds"]["earthquakes"], first)
        self.assertEqual(opener.open.call_count, 1)

        opener.open.side_effect = OSError("Provider offline")
        with patch("ayat.phases.world_monitor.time.monotonic", return_value=monitor._next_refresh + 1):
            stale = monitor.snapshot()["feeds"]["earthquakes"]
        self.assertEqual(stale, {**first, "status": "cached"})

    def test_unavailable_provider_stays_empty(self):
        opener = Mock()
        opener.open.side_effect = OSError("Provider offline")
        monitor = WorldMonitor(opener)
        result = monitor.snapshot()
        self.assertEqual(set(result["feeds"]), set(monitor.FEEDS))
        for feed in result["feeds"].values():
            self.assertEqual(feed["status"], "unavailable")
            self.assertEqual(feed["items"], [])
            self.assertIsNone(feed["updatedAt"])


if __name__ == "__main__":
    unittest.main()
