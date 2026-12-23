"""Valida referências, integridade e, opcionalmente, os esquemas PBIP/PBIR oficiais."""
from pathlib import Path
import argparse, csv, json, urllib.request
from build_native import ROOT, OUT, MODEL, REPORT

def read(path): return json.loads(path.read_text(encoding="utf-8"))
def check():
    model=read(MODEL/"model.bim")["model"]
    tabs={t["name"]:t for t in model["tables"]}
    assert len(tabs)==4 and len(model["relationships"])==3
    fields={n:{c["name"] for c in t["columns"]} for n,t in tabs.items()}
    measures={n:{m["name"] for m in t.get("measures",[])} for n,t in tabs.items()}
    assert sum(map(len,measures.values()))==13
    assert all(rel["fromColumn"] in fields[rel["fromTable"]] and rel["toColumn"] in fields[rel["toTable"]] for rel in model["relationships"])
    visuals=list(REPORT.rglob("visual.json"))
    assert len(visuals)==12
    for path in visuals:
        v=read(path)
        assert v["name"]==path.parent.name
        pos=v["position"]
        assert pos["x"]+pos["width"]<=1280 and pos["y"]+pos["height"]<=840
        for role in v["visual"]["query"]["queryState"].values():
            for p in role["projections"]:
                kind,field=next(iter(p["field"].items()))
                valid=measures if kind=="Measure" else fields
                assert field["Property"] in valid[field["Expression"]["SourceRef"]["Entity"]]
    def rows(t):
        with (ROOT/"data"/f"{t}.csv").open(encoding="utf-8-sig") as f: return list(csv.DictReader(f))
    dims=rows("dim_cenario"); horas=rows("fato_hora"); equipes=rows("fato_equipe")
    expected={"BASE":(3240,2448,792,22),"BASE_DIM":(3240,3240,0,29),"PICO20":(3840,2448,1392,22),"PICO20_DIM":(3840,3840,0,34)}
    for d in dims:
        key=d["cenario_id"]
        hs=[r for r in horas if r["cenario_id"]==key]; es=[r for r in equipes if r["cenario_id"]==key]
        actual=(int(d["saldo_inicial"])+sum(int(r["entradas"]) for r in hs),
                sum(int(r["expedidos_projetados"]) for r in hs),int(hs[-1]["saldo_fechamento"]),
                sum(int(r["equipe"]) for r in es))
        assert actual==expected[key], (key,actual)
    print("OK: 4 tabelas, 3 relacionamentos, 13 medidas, 12 visuais, referências e totais reconciliados.")

def check_schema():
    import jsonschema
    from referencing import Registry,Resource
    from referencing.jsonschema import DRAFT7
    cache={}
    def retrieve(uri):
        if not uri.startswith("https://developer.microsoft.com/json-schemas/fabric/"): raise ValueError(uri)
        if uri not in cache:
            with urllib.request.urlopen(uri,timeout=20) as r:
                cache[uri]=Resource.from_contents(json.load(r),default_specification=DRAFT7)
        return cache[uri]
    registry=Registry(retrieve=retrieve)
    count=0
    for p in OUT.rglob("*"):
        if not p.is_file() or p.suffix not in {".json",".pbip",".pbir",".pbism"}: continue
        d=read(p)
        if "$schema" not in d: continue
        s=retrieve(d["$schema"]).contents
        jsonschema.validators.validator_for(s)(s,registry=registry).validate(d)
        count+=1
    print(f"OK: {count} arquivos validados contra esquemas oficiais.")

if __name__=="__main__":
    a=argparse.ArgumentParser();a.add_argument("--schema",action="store_true");opts=a.parse_args()
    check()
    if opts.schema: check_schema()
