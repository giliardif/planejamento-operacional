"""Motor de capacidade por intervalo. Paridade com dist/model.js nos controles da UI."""
import json
from pathlib import Path
from typing import Annotated
from pydantic import BaseModel, ConfigDict, Field, StrictInt

ROOT = Path(__file__).resolve().parents[1]
Growth = Annotated[StrictInt, Field(ge=-50, le=100)]
Efficiency = Annotated[StrictInt, Field(ge=50, le=100)]
Staff = Annotated[StrictInt, Field(ge=0, le=200)]


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid")
    growth: Growth
    efficiency: Efficiency
    people: Annotated[list[Staff], Field(min_length=3, max_length=3)]


def load_snapshot():
    # O ETL gera este snapshot Gold; ler JSON literal, nunca executar JavaScript.
    raw = (ROOT / "dist" / "planning-data.js").read_text(encoding="utf-8").strip()
    prefix = "window.PLANNING_DATA = "
    if not raw.startswith(prefix) or not raw.endswith(";"):
        raise ValueError("Snapshot inválido")
    return validate_snapshot(json.loads(raw[len(prefix):-1]))


def validate_snapshot(d):
    if (
        d["source"] != "synthetic" or len(d["stages"]) != 3
        or len(d["arrivals"]) != 8 or d["snapshot"] != "10:00" or d["cutoff"] != "18:00"
        or not all(type(n) is int and n >= 0 for n in [d["initial_backlog"], *d["arrivals"]])
        or not all(type(s["rate"]) is int and s["rate"] > 0 for s in d["stages"])
        or d["quality"]["accepted"] != d["initial_backlog"] + sum(d["arrivals"])
    ):
        raise ValueError("Snapshot incompatível com a demonstração")
    Scenario(growth=0, efficiency=d["efficiency"], people=[s["people"] for s in d["stages"]])
    return d


def ceildiv(n, d):
    return -(-n // d)


def simulate(data, config: Scenario):
    # Inteiros e arredondamento half-up para reproduzir Math.round da UI.
    arrivals = [(n * (100 + config.growth) + 50) // 100 for n in data["arrivals"]]
    stages = data["stages"]
    capacities = [(p * s["rate"] * config.efficiency) // 100
                  for p, s in zip(config.people, stages)]
    capacity = min(capacities)
    backlog = data["initial_backlog"]
    shipped = 0
    rows = []
    for i, arrival in enumerate(arrivals):
        available = backlog + arrival
        done = min(available, capacity)
        backlog = available - done
        shipped += done
        rows.append(dict(hour=10 + i, demand=arrival, available=available,
                         shipped=done, backlog=backlog, capacity=capacity))
    total = data["initial_backlog"] + sum(arrivals)
    required_rate = max(ceildiv(total, len(arrivals)),
                        *(ceildiv(sum(arrivals[i:]), len(arrivals)-i)
                          for i in range(1, len(arrivals))))
    required_people = [ceildiv(required_rate * 100, s["rate"] * config.efficiency)
                       for s in stages]
    return {
        "rows": rows, "capacities": capacities, "capacity": capacity,
        "backlog": backlog, "shipped": shipped, "total": total,
        "coverage": shipped / total * 100 if total else None,
        "utilization": total / (capacity * len(arrivals)) * 100 if capacity else None,
        "bottleneck": stages[capacities.index(capacity)]["name"],
        "requiredPeople": required_people, "requiredRate": required_rate,
        "extra": sum(max(0, n-p) for n,p in zip(required_people, config.people)),
    }
