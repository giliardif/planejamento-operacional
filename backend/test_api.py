import json
import subprocess
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from backend.main import app, DATA
from backend.model import ROOT, Scenario, simulate


class APITest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_health_and_snapshot(self):
        self.assertEqual(self.client.get("/healthz").json()["status"], "ok")
        self.assertEqual(self.client.get("/api/v1/snapshot").json(), DATA)
        self.assertEqual(DATA["source"], "synthetic")

    def test_base(self):
        result = self.client.get("/api/v1/base").json()["result"]
        self.assertEqual((result["total"], result["shipped"], result["backlog"], result["extra"]),
                         (3240, 2448, 792, 7))
        self.assertEqual(result["requiredPeople"], [15, 8, 6])

    def test_peak_and_resize(self):
        payload = {"growth":20, "efficiency":85, "people":[12,6,4]}
        result = self.client.post("/api/v1/simulate", json=payload).json()["result"]
        self.assertEqual((result["total"],result["backlog"], result["requiredPeople"]), (3840,1392,[18,9,7]))
        payload["people"] = result["requiredPeople"]
        adjusted = self.client.post("/api/v1/simulate", json=payload).json()["result"]
        self.assertEqual((adjusted["backlog"], adjusted["shipped"]), (0,3840))

    def test_invalid_payloads(self):
        base = {"growth":0, "efficiency":85, "people":[12,6,4]}
        for invalid in [{"growth":101},{"growth":True},{"efficiency":0},{"efficiency":"85"},
                        {"people":[12,6]},{"people":[12,-1,4]},{"people":[12,6,4.5]},
                        {"people":[201,6,4]},{"unknown":1}]:
            with self.subTest(invalid=invalid):
                self.assertEqual(self.client.post("/api/v1/simulate",json=base|invalid).status_code,422)

    def test_assets_available(self):
        for path in ["/","/styles.css","/model.js","/planning-data.js","/api-client.js","/app.js","/docs"]:
            self.assertEqual(self.client.get(path).status_code,200,path)
        self.assertEqual(self.client.get("/api/v1/does-not-exist").status_code,404)

    def test_parity_all_scenarios(self):
        configs = [
            dict(growth=g, efficiency=e, people=p)
            for g in range(-50,101,5) for e in range(50,101,5)
            for p in [[12,6,4],[0,6,4],[200,200,200],[15,8,6]]
        ]
        # Reais casos da interface e limites, com 1.364 comparações.
        js = """const fs=require('fs'), {simulate}=require('./dist/model.js');
        const {data,configs}=JSON.parse(fs.readFileSync(0,'utf8'));
        console.log(JSON.stringify(configs.map(c=>simulate(data,c))));"""
        expected = json.loads(subprocess.check_output(["node","-e",js],cwd=ROOT,
                    input=json.dumps({"data":DATA,"configs":configs}).encode()))
        for cfg, want in zip(configs, expected):
            got = simulate(DATA, Scenario(**cfg))
            self.assertEqual(got, want, cfg)
            self.assertEqual(got["total"],got["shipped"]+got["backlog"])


if __name__ == "__main__":
    unittest.main()
