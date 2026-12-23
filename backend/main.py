"""API somente leitura e simulação. Sem credenciais, banco ou mutações remotas."""
from fastapi import FastAPI, HTTPException, Response
from fastapi.staticfiles import StaticFiles
from .model import ROOT, Scenario, load_snapshot, simulate

DATA = load_snapshot()
VERSION = "1.0.0"
app = FastAPI(title="Planejamento Operacional | API", version=VERSION,
              description="Demonstração com dados sintéticos. Resultados são projeções, não SLA real.")


@app.get("/healthz")
def health():
    return {"status": "ok", "version": VERSION, "source": DATA["source"]}


@app.get("/api/v1/snapshot")
def snapshot(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return DATA


def scenario_response(config: Scenario):
    result = simulate(DATA, config)
    return {"source": DATA["source"], "snapshot_generated_at": DATA["generated_at"],
            "config": config.model_dump(), "result": result}


@app.get("/api/v1/base")
def base(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return scenario_response(Scenario(growth=0, efficiency=DATA["efficiency"],
                                     people=[s["people"] for s in DATA["stages"]]))


@app.post("/api/v1/simulate")
def calculate(config: Scenario, response: Response):
    response.headers["Cache-Control"] = "no-store"
    return scenario_response(config)


@app.get("/api/{unknown:path}", include_in_schema=False)
def unknown_api(unknown: str):
    raise HTTPException(404, "Endpoint não encontrado")


# A mesma interface pode ser aberta neste ambiente para homologação ponta a ponta.
app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="preview")
