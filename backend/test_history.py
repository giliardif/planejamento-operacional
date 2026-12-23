import unittest
from datetime import date
from unittest.mock import patch
from fastapi.testclient import TestClient
from backend.main import app, DATA
from backend.storage import DatabaseUnavailable
from backend.model import simulate, Scenario


class HistoryTest(unittest.TestCase):
    client = TestClient(app)

    def test_static_history_identified(self):
        with patch("backend.storage.database_enabled",return_value=False):
            h=self.client.get("/api/v1/history").json()
            self.assertEqual(h["storage"],"static")
            self.assertEqual(h["days"][0]["demand"],3240)
            self.assertEqual(self.client.get("/api/v1/snapshot?date=2026-12-21").status_code,404)

    def test_date_propagates_to_simulation(self):
        data={**DATA,"scenario_date":"2026-12-21","arrivals":[100]*8,"quality":{"accepted":1040,"rejected":2}}
        with patch("backend.storage.database_enabled",return_value=True), patch("backend.storage.query",return_value=[(data,)]) as q:
            got=self.client.post("/api/v1/simulate?date=2026-12-21",json={"growth":0,"efficiency":85,"people":[12,6,4]}).json()
            self.assertEqual(got["result"]["total"],1040)
            self.assertEqual(got["result"]["backlog"],0)
            self.assertEqual(q.call_args.args[1],(date(2026,12,21),))

    def test_database_outage_is_not_fake_live(self):
        with patch("backend.storage.database_enabled",return_value=True),patch("backend.storage.query",side_effect=DatabaseUnavailable()):
            for path in ("/api/v1/history","/api/v1/snapshot","/healthz"):
                self.assertEqual(self.client.get(path).status_code,503)

    def test_malformed_date(self):
        self.assertEqual(self.client.get("/api/v1/snapshot?date=invalid").status_code,422)
