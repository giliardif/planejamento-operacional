"""Gera um projeto Power BI editável (PBIP/PBIR + TMSL) sem depender do Desktop."""
from pathlib import Path
import csv, json, uuid

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "native"
NAME = "PlanejamentoOperacional"
REPORT = OUT / f"{NAME}.Report"
MODEL = OUT / f"{NAME}.SemanticModel"
BASE = "https://developer.microsoft.com/json-schemas/fabric/"
REP = "item/report/definition/"
SCHEMAS = {
    "pbip":"pbip/pbipProperties/1.0.0/schema.json",
    "pbir":"item/report/definitionProperties/2.0.0/schema.json",
    "pbism":"item/semanticModel/definitionProperties/1.0.0/schema.json",
    "version": REP+"versionMetadata/1.0.0/schema.json",
    "pages":REP+"pagesMetadata/1.0.0/schema.json",
    "page":REP+"page/2.0.0/schema.json",
    "report":REP+"report/3.0.0/schema.json",
    "visual":REP+"visualContainer/2.0.0/schema.json",
}
def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")

def schema(kind, **props):
    return {"$schema":BASE+SCHEMAS[kind], **props}

def tag(name):
    return str(uuid.uuid5(uuid.NAMESPACE_URL,"planejamento-operacional/"+name))

def m_quote(value):
    return '"' + value.replace('"','""') + '"'

def table(name, types, sorts=None):
    with (ROOT/"data"/f"{name}.csv").open(encoding="utf-8-sig",newline="") as f:
        rows=list(csv.DictReader(f))
    sorts=sorts or {}
    cols=[]
    for key, typ in types.items():
        col={"name":key,"dataType":typ,"sourceColumn":key,
             "summarizeBy":"none","lineageTag":tag(f"{name}.{key}")}
        if key in sorts: col["sortByColumn"]=sorts[key]
        if typ=="dateTime": col["formatString"]="dd/MM/yyyy"
        if typ=="int64": col["formatString"]="#,0"
        cols.append(col)
    mtypes={"string":"text","int64":"Int64.Type","dateTime":"date"}
    # #table com tipo explícito e dados embutidos: sem dependências de caminho ou gateway.
    type_expr="type table ["+", ".join(f"{k} = {mtypes[v]}" for k,v in types.items())+"]"
    def m_value(k,v):
        if types[k]=="int64": return str(int(v))
        if types[k]=="dateTime": return "#date("+", ".join(str(int(i)) for i in v.split("-"))+")"
        return m_quote(v)
    values=["    {"+", ".join(m_value(k,r[k]) for k in types)+"}" for r in rows]
    expr=["let","    Fonte = #table("+type_expr+", {",",\n".join(values),"    })","in","    Fonte"]
    return {"name":name,"lineageTag":tag(name),"columns":cols,"partitions":[
        {"name":name,"mode":"import","source":{"type":"m","expression":expr}}]}

def measure(name,expr,fmt="#,0"):
    return {"name":name,"expression":expr,"formatString":fmt,"lineageTag":tag("measure/"+name)}

def scenario(expr, all_hours=False):
    extra=", REMOVEFILTERS(fato_hora)" if all_hours else ""
    return ("VAR C = SELECTEDVALUE(dim_cenario[cenario_id], \"BASE\")\n"
        +f"RETURN CALCULATE({expr}{extra}, REMOVEFILTERS(dim_cenario), dim_cenario[cenario_id] = C)")

def build_model():
    d=table("dim_cenario",{"cenario_id":"string","cenario":"string","data":"dateTime","origem":"string",
      "variacao_entradas_pct":"int64","eficiencia_pct":"int64","saldo_inicial":"int64","inicio":"string","corte":"string","taxa_minima_pedidos_h":"int64"})
    h=table("fato_hora",{"cenario_id":"string","hora_indice":"int64","hora_inicio":"string","hora_fim":"string",
       **{k:"int64" for k in ["saldo_abertura","entradas","disponiveis","capacidade_pedidos","expedidos_projetados","saldo_fechamento"]}},
        {"hora_inicio":"hora_indice","hora_fim":"hora_indice"})
    e=table("dim_etapa",{"etapa_id":"int64","etapa":"string","taxa_nominal_pedidos_h_pessoa":"int64"},{"etapa":"etapa_id"})
    f=table("fato_equipe",{"cenario_id":"string",**{k:"int64" for k in ["etapa_id","equipe","capacidade_efetiva_pedidos_h","equipe_minima","reforco_necessario"]}})
    d["measures"]=[
        measure("Cenário exibido",scenario("SELECTEDVALUE(dim_cenario[cenario])"),""),
        measure("Demanda total",scenario("SUM(dim_cenario[saldo_inicial]) + SUM(fato_hora[entradas])",True)),
        measure("Expedição prevista",scenario("SUM(fato_hora[expedidos_projetados])",True)),
        measure("Capacidade do turno",scenario("SUM(fato_hora[capacidade_pedidos])",True)),
        measure("Pendência no corte","[Demanda total] - [Expedição prevista]"),
        measure("Atendimento previsto","DIVIDE([Expedição prevista], [Demanda total])","0.0%"),
        measure("Equipe total",scenario("SUM(fato_equipe[equipe])")),
        measure("Equipe mínima",scenario("SUM(fato_equipe[equipe_minima])")),
        measure("Reforço necessário",scenario("SUM(fato_equipe[reforco_necessario])")),
        measure("Entradas por hora",scenario("SUM(fato_hora[entradas])")),
        measure("Capacidade por hora",scenario("SUM(fato_hora[capacidade_pedidos])")),
        measure("Saldo por hora",scenario("SUM(fato_hora[saldo_fechamento])")),
        measure("Capacidade da etapa",scenario("SUM(fato_equipe[capacidade_efetiva_pedidos_h])")),
    ]
    def rel(fr,fc,to,tc):
        return {"name":tag(f"{fr}.{fc}-{to}.{tc}"),"fromTable":fr,"fromColumn":fc,
                "toTable":to,"toColumn":tc,"crossFilteringBehavior":"oneDirection"}
    model={"name":NAME,"compatibilityLevel":1600,"model":{"name":"Model","culture":"pt-BR",
          "defaultPowerBIDataSourceVersion":"powerBI_V3",
          "tables":[d,e,h,f],"relationships":[rel("fato_hora","cenario_id","dim_cenario","cenario_id"),
          rel("fato_equipe","cenario_id","dim_cenario","cenario_id"),
          rel("fato_equipe","etapa_id","dim_etapa","etapa_id")],
          "annotations":[{"name":"PBI_QueryOrder","value":json.dumps([d["name"],e["name"],h["name"],f["name"]])},
                         {"name":"PBI_ProTooling","value":"[\"DevMode\"]"}]}}
    write(MODEL/"definition.pbism",schema("pbism",version="1.0",settings={}))
    write(MODEL/"model.bim",model)

def projection(table, prop, kind="Measure"):
    return {"field":{kind:{"Expression":{"SourceRef":{"Entity":table}},"Property":prop}},
            "queryRef":f"{table}.{prop}","nativeQueryRef":prop}

def M(name): return projection("dim_cenario", name)
def C(table,col): return projection(table,col,"Column")

def visual(page, name, typ, pos, fields, order, title=None):
    x,y,w,h=pos
    v={"visualType":typ,"query":{"queryState":{r:{"projections":p} for r,p in fields.items()}},
       "drillFilterOtherVisuals":True}
    if title:
        v["visualContainerObjects"]={"title":[{"properties":{"show":{"expr":{"Literal":{"Value":"true"}}},
                    "text":{"expr":{"Literal":{"Value":"'"+title.replace("'","''")+"'"}}}}}]}
    if typ=="slicer":
        v["objects"]={"selection":[{"properties":{"singleSelect":{"expr":{"Literal":{"Value":"true"}}}}}]}
    file=REPORT/"definition"/"pages"/page/"visuals"/name/"visual.json"
    write(file,schema("visual",name=name,position={"x":x,"y":y,"z":order*1000,
      "width":w,"height":h,"tabOrder":order*1000},visual=v))

def build_report():
    write(OUT/f"{NAME}.pbip",schema("pbip",version="1.0",artifacts=[{"report":{"path":f"{NAME}.Report"}}],settings={"enableAutoRecovery":True}))
    write(REPORT/"definition.pbir",schema("pbir",version="4.0",datasetReference={"byPath":{"path":f"../{NAME}.SemanticModel"}}))
    de=REPORT/"definition"
    write(de/"version.json",schema("version",version="2.0.0"))
    write(de/"report.json",schema("report",themeCollection={}))
    page="VisaoGeral"
    write(de/"pages/pages.json",schema("pages",pageOrder=[page],activePageName=page))
    write(de/f"pages/{page}/page.json",schema("page",name=page,displayName="Planejamento operacional — dados simulados",
        displayOption="FitToPage",width=1280,height=840))
    visual(page,"cenario","slicer",(20,18,420,110),{"Values":[C("dim_cenario","cenario")]},0,"Selecione o cenário")
    visual(page,"cenarioExibido","card",(460,18,800,110),{"Values":[M("Cenário exibido")]},1,"Cenário em análise • dados simulados")
    for i,n in enumerate(["Demanda total","Capacidade do turno","Atendimento previsto","Pendência no corte","Equipe total"]):
        visual(page,f"kpi{i}","card",(20+252*i,145,232,115),{"Values":[M(n)]},2+i)
    visual(page,"demandaCapacidade","clusteredColumnChart",(20,278,760,280),{"Category":[C("fato_hora","hora_inicio")],
            "Y":[M("Entradas por hora"),M("Capacidade por hora")]},7,"Demanda × capacidade por hora")
    visual(page,"equipe","clusteredBarChart",(800,278,460,280),{"Category":[C("dim_etapa","etapa")],
            "Y":[M("Equipe total"),M("Equipe mínima")]},8,"Dimensionamento por etapa")
    visual(page,"saldo","lineChart",(20,576,760,244),{"Category":[C("fato_hora","hora_fim")],"Y":[M("Saldo por hora")]},9,"Saldo ao final da hora")
    visual(page,"reforco","card",(800,576,220,244),{"Values":[M("Reforço necessário")]},10)
    visual(page,"expedicao","card",(1040,576,220,244),{"Values":[M("Expedição prevista")]},11)

if __name__ == "__main__":
    build_model(); build_report()
    print(OUT)
