/* Exportação tabular da base sintética oficial do dashboard. Node.js, sem pacotes. */
const fs = require('node:fs');
const path = require('node:path');
const {simulate} = require('../dist/model.js');
const root = path.resolve(__dirname, '..');

function readSnapshot() {
  const raw = fs.readFileSync(path.join(root, 'dist/planning-data.js'), 'utf8').trim();
  const prefix = 'window.PLANNING_DATA = ';
  if (!raw.startsWith(prefix) || !raw.endsWith(';')) throw new Error('Snapshot inesperado');
  return JSON.parse(raw.slice(prefix.length, -1));
}
function buildTables(data) {
  if (data.source !== 'synthetic') throw new Error('Esta exportação é exclusiva da demonstração sintética.');
  const basePeople = data.stages.map(s => s.people);
  const definitions = [
    ['BASE', 'Base — equipe atual', 0, false],
    ['BASE_DIM', 'Base — equipe dimensionada', 0, true],
    ['PICO20', 'Pico +20% — equipe atual', 20, false],
    ['PICO20_DIM', 'Pico +20% — equipe dimensionada', 20, true],
  ];
  const scenarios = [], hourly = [], staffing = [];
  const stages = data.stages.map((s,i) => ({
    etapa_id: i + 1, etapa: s.name, taxa_nominal_pedidos_h_pessoa: s.rate,
  }));
  for (const [id, name, growth, dimensioned] of definitions) {
    const config = {growth, efficiency:data.efficiency, people:basePeople};
    const pre = simulate(data, config);
    if (dimensioned) config.people = pre.requiredPeople.map((n,i) => Math.max(n, basePeople[i]));
    const result = simulate(data, config);
    scenarios.push({
      cenario_id:id, cenario:name, data: data.scenario_date, origem:'SIMULADO',
      variacao_entradas_pct: growth, eficiencia_pct:config.efficiency,
      saldo_inicial:data.initial_backlog, inicio:data.snapshot, corte:data.cutoff,
      taxa_minima_pedidos_h:result.requiredRate,
    });
    let opening = data.initial_backlog;
    for (const row of result.rows) {
      hourly.push({
        cenario_id:id, hora_indice:row.hour,
        hora_inicio:String(row.hour).padStart(2,'0')+':00',
        hora_fim:String(row.hour+1).padStart(2,'0')+':00',
        saldo_abertura:opening, entradas:row.demand, disponiveis:row.available,
        capacidade_pedidos:row.capacity, expedidos_projetados:row.shipped, saldo_fechamento:row.backlog,
      });
      opening = row.backlog;
    }
    for (let i=0;i<stages.length;i++) {
      staffing.push({
        cenario_id:id, etapa_id:stages[i].etapa_id, equipe:config.people[i],
        capacidade_efetiva_pedidos_h:result.capacities[i],
        equipe_minima:result.requiredPeople[i],
        reforco_necessario:Math.max(0,result.requiredPeople[i]-config.people[i]),
      });
    }
  }
  return {dim_cenario:scenarios, dim_etapa:stages, fato_hora:hourly, fato_equipe:staffing};
}
function csv(rows) {
  const fields = Object.keys(rows[0]);
  const quote = value => '"' + String(value).replaceAll('"','""') + '"';
  return '\uFEFF' + [fields.join(','), ...rows.map(row => fields.map(f => quote(row[f])).join(','))].join('\r\n')+'\r\n';
}
function writeTables(tables, destination) {
  fs.mkdirSync(destination,{recursive:true});
  for (const [name,rows] of Object.entries(tables)) fs.writeFileSync(path.join(destination,name+'.csv'),csv(rows),'utf8');
}
if (require.main === module) {
  const tables=buildTables(readSnapshot());
  writeTables(tables,path.join(__dirname,'data'));
  console.log(Object.fromEntries(Object.entries(tables).map(([name,rows])=>[name,rows.length])));
}
module.exports = {readSnapshot,buildTables,csv};
