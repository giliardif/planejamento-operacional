window.PLANNING_DATA = {
  "source": "synthetic",
  "scenario_date": "2026-12-22",
  "generated_at": "2026-12-22T19:40:53.173764+00:00",
  "snapshot": "10:00",
  "cutoff": "18:00",
  "initial_backlog": 240,
  "arrivals": [
    260,
    360,
    480,
    530,
    500,
    390,
    280,
    200
  ],
  "efficiency": 85,
  "stages": [
    {
      "name": "Separação",
      "people": 12,
      "rate": 32
    },
    {
      "name": "Conferência",
      "people": 6,
      "rate": 65
    },
    {
      "name": "Expedição",
      "people": 4,
      "rate": 90
    }
  ],
  "quality": {
    "accepted": 3240,
    "rejected": 0
  },
  "origin": {
    "repository": "giliardif/etl-logistics-pipeline",
    "reference_commit": "70164ec98dcde8795734124242c3e8a45a11c141",
    "historical_orders": 1200
  }
};
