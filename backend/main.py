"""API Gold somente leitura, com escolha de data e simulação."""
from datetime import date as Date
from fastapi import FastAPI, HTTPException, Response, Request
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from .model import ROOT, Scenario, simulate
from . import storage, pipeline

DATA = storage.STATIC  # snapshot legado para testes e contingência offline
VERSION = "2.0.0-preview"
app = FastAPI(title="Planejamento Operacional | API", version=VERSION,
              description="Demonstração com dados sintéticos. Resultados são projeções, não SLA real.")


def get_data(day=None):
    data = storage.snapshot(day)
    if data is None:
        raise HTTPException(404, "Cenário não encontrado")
    return data


@app.exception_handler(storage.DatabaseUnavailable)
def db_error(request: Request, exc):
    return JSONResponse(status_code=503, content={"detail": "Banco temporariamente indisponível"})


@app.get("/healthz")
def health():
    data = get_data()
    return {"status": "ok", "version": VERSION, "source": data["source"],
            "storage": "postgresql" if storage.database_enabled() else "static",
            "scenario_date": data["scenario_date"]}


@app.get("/api/v1/snapshot")
def snapshot(response: Response, date: Date | None = None):
    response.headers["Cache-Control"] = "no-store"
    return get_data(date)


@app.get("/api/v1/history")
def history(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"source": "synthetic", "storage": "postgresql" if storage.database_enabled() else "static",
            "days": storage.history()}


def scenario_response(data, config: Scenario):
    result = simulate(data, config)
    return {"source": data["source"], "snapshot_generated_at": data["generated_at"],
            "config": config.model_dump(), "result": result}


@app.get("/api/v1/base")
def base(response: Response, date: Date | None = None):
    response.headers["Cache-Control"] = "no-store"
    data = get_data(date)
    return scenario_response(data, Scenario(growth=0, efficiency=data["efficiency"],
                                     people=[s["people"] for s in data["stages"]]))


@app.post("/api/v1/simulate")
def calculate(config: Scenario, response: Response, date: Date | None = None):
    response.headers["Cache-Control"] = "no-store"
    return scenario_response(get_data(date), config)


@app.get("/api/v1/pipeline")
def pipeline_status(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return {"enabled": pipeline.enabled(), "source": "synthetic"}


@app.post("/api/v1/pipeline")
def execute_pipeline(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return pipeline.run()


@app.get("/api/{unknown:path}", include_in_schema=False)
def unknown_api(unknown: str):
    raise HTTPException(404, "Endpoint não encontrado")


# A mesma interface pode ser aberta neste ambiente para homologação ponta a ponta.
app.mount("/", StaticFiles(directory=ROOT / "dist", html=True), name="preview")
