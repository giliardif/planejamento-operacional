"""Extensão operacional do ETL de logística de Giliardi Freitas.

Gera base sintética de carga futura; nenhuma previsão usa dados de uma empresa.
"""
import csv
from collections import Counter
import json
from datetime import datetime, timezone
from pathlib import Path
from etl_pipeline import run_pipeline

ROOT = Path(__file__).resolve().parent


def build(root=ROOT):
    root = Path(root)
    # Reutiliza o pipeline original, preservado sem alterações.
    historical = run_pipeline(output_dir=root / "data/logistics")
    base = root / "data/planning"
    for layer in ("bronze", "silver", "gold"):
        (base / layer).mkdir(parents=True, exist_ok=True)
    arrivals = [260, 360, 480, 530, 500, 390, 280, 200]
    batches = [(-1, 240)] + list(enumerate(arrivals))
    orders = [{"order_id": f"OP-{i}-{j:04}", "available_slot": i,
               "cutoff": "18:00", "units": 1}
              for i, amount in batches for j in range(amount)]
    def write_csv(layer, rows):
        with (base / layer / "orders.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=list(orders[0]))
            writer.writeheader()
            writer.writerows(rows)

    write_csv("bronze", orders)
    clean, seen, rejected = [], set(), 0
    for row in orders:
        valid = (row["order_id"] and row["order_id"] not in seen and
                 -1 <= row["available_slot"] < 8 and row["units"] == 1 and
                 row["cutoff"] == "18:00")
        if valid:
            clean.append(row)
            seen.add(row["order_id"])
        else:
            rejected += 1
    write_csv("silver", clean)
    hourly = Counter(row["available_slot"] for row in clean)
    assert len(clean) + rejected == len(orders)
    report = {
        "source": "synthetic", "scenario_date": "2026-12-22",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "snapshot": "10:00", "cutoff": "18:00", "initial_backlog": hourly[-1],
        "arrivals": [hourly[i] for i in range(8)], "efficiency": 85,
        "stages": [{"name": "Separação", "people": 12, "rate": 32},
                   {"name": "Conferência", "people": 6, "rate": 65},
                   {"name": "Expedição", "people": 4, "rate": 90}],
        "quality": {"accepted": len(clean), "rejected": rejected},
        "origin": {"repository": "giliardif/etl-logistics-pipeline",
                   "reference_commit": "70164ec98dcde8795734124242c3e8a45a11c141",
                   "historical_orders": historical["quality"]["accepted_rows"]},
    }
    text = json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)
    (base / "gold/planning.json").write_text(text, encoding="utf-8")
    (root / "dist").mkdir(parents=True, exist_ok=True)
    (root / "dist/planning-data.js").write_text("window.PLANNING_DATA = " + text + ";\n", encoding="utf-8")
    return report


if __name__ == "__main__":
    print(json.dumps(build()["quality"]))
