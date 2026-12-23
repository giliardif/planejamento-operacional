'use strict';
let data=window.PLANNING_DATA;
const {simulate}=window.PlanningModel;
const $=id=>document.getElementById(id);
const fmt=n=>Number(n).toLocaleString('pt-BR');
const pct=n=>n===null?'—':n.toLocaleString('pt-BR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%';
const sum=arr=>arr.reduce((s,n)=>s+n,0);
let baseConfig={growth:0,efficiency:data.efficiency,people:data.stages.map(s=>s.people)};
let baseline=simulate(data,baseConfig);
let config={...baseConfig,people:[...baseConfig.people]}, current=baseline;
const dateLabel=h=>String(h).padStart(2,'0')+':00';
const put=(id,value)=>{$(id).textContent=value};
const stageName=x=>x.name;
function staffControls(){
  $('staff-inputs').innerHTML=data.stages.map((s,i)=>'<div class="staff-row"><div><label for="staff-'+i+'">'+s.name+'</label><small>'+s.rate+' pedidos/pessoa/h · taxa nominal</small></div><div class="stepper"><button type="button" data-i="'+i+'" data-d="-1" aria-label="Reduzir '+s.name+'">−</button><input id="staff-'+i+'" aria-label="Colaboradores em '+s.name+'" type="number" min="0" max="200" step="1" value="'+s.people+'"><button type="button" data-i="'+i+'" data-d="1" aria-label="Aumentar '+s.name+'">+</button></div></div>').join('');
  document.querySelectorAll('.stepper button').forEach(el=>el.addEventListener('click',()=>{let i=+el.dataset.i;config.people[i]=Math.max(0,Math.min(200,config.people[i]+Number(el.dataset.d)));render()}));
  data.stages.forEach((s,i)=>{$('staff-'+i).addEventListener('change',e=>{const n=Number(e.target.value);config.people[i]=Number.isFinite(n)?Math.max(0,Math.min(200,Math.trunc(n))):config.people[i];render()})});
  }
function setupMenuToggle(){
  const app=document.querySelector('.app'), button=$('menu-toggle');
  button.addEventListener('click',()=>{
    const collapsed=app.classList.toggle('menu-collapsed');
    button.setAttribute('aria-expanded',String(!collapsed));
    const label=collapsed?'Expandir menu':'Recolher menu';
    button.setAttribute('aria-label',label);
    button.title=label;
  });
}
function controls(){
  setupMenuToggle();
  staffControls();
  $('date-select').addEventListener('change',e=>loadData(e.target.value));
  $('reload-data').addEventListener('click',()=>loadData());
  for(const key of ['growth','efficiency']) $(key).addEventListener('input',e=>{config[key]=+e.target.value;render()});
  $('scenario-select').addEventListener('change',e=>{const values={base:[0,85],peak:[20,85],low:[0,75]};if(values[e.target.value])preset(...values[e.target.value])});
  $('reset').addEventListener('click',()=>preset(0,85));
  $('preset-base').addEventListener('click',()=>preset(0,85));
  $('preset-peak').addEventListener('click',()=>preset(20,85));
  $('preset-low').addEventListener('click',()=>preset(0,75));
  $('go-sim').addEventListener('click',()=>showScreen('simulator'));
  $('apply').addEventListener('click',()=>{config.people=config.people.map((p,i)=>Math.max(p,current.requiredPeople[i]));render()});
  $('export').addEventListener('click',exportCsv);
  document.querySelectorAll('.nav-link, [data-screen]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();showScreen(a.getAttribute('href').slice(1));}));
}
function preset(growth,efficiency){config={growth,efficiency,people:[...baseConfig.people]};render()}
function drawChart(r){
  const ceil=Math.max(100,Math.ceil(Math.max(...r.rows.map(x=>x.demand),r.capacity)*1.12/100)*100);
  const ticks=[ceil,ceil*.75,ceil*.5,ceil*.25,0];
  $('chart').innerHTML='<div class="axis">'+ticks.map(n=>'<span>'+fmt(n)+'</span>').join('')+'</div><div class="bars">'+r.rows.map(x=>'<div class="bar-group"><div class="bar demand" style="height:'+(100*x.demand/ceil)+'%" title="'+dateLabel(x.hour)+' · '+fmt(x.demand)+' entradas"></div><div class="bar capacity" style="height:'+(100*x.capacity/ceil)+'%" title="'+dateLabel(x.hour)+' · '+fmt(x.capacity)+' capacidade"></div></div>').join('')+'</div><div></div><div class="xlabels">'+r.rows.map(x=>'<span>'+String(x.hour).padStart(2,'0')+'h</span>').join('')+'</div>';
  $('chart').setAttribute('aria-label','Entradas e capacidade por hora. '+r.rows.map(x=>dateLabel(x.hour)+': '+x.demand+' entradas, '+x.capacity+' capacidade').join('; '));
}
function drawStages(r){
  const max=Math.max(1,...r.capacities,r.requiredRate);
  $('stages').innerHTML=data.stages.map((s,i)=>{
    const bottleneck=r.capacities[i]===r.capacity;
    return '<div class="stage"><div class="stage-top"><span>'+s.name+' '+(bottleneck?'<span class="bottleneck">Gargalo</span>':'')+'</span><b>'+fmt(r.capacities[i])+' ped/h</b></div><div class="stage-track"><span class="'+(bottleneck?'restrict':'')+'" style="width:'+100*r.capacities[i]/max+'%"></span></div><div class="stage-meta"><span>'+config.people[i]+' colaboradores</span><span>'+(s.rate*config.efficiency/100).toLocaleString('pt-BR',{maximumFractionDigits:1})+' ped/pessoa/h efetivos</span></div></div>';
  }).join('');
  put('stage-foot','Capacidade necessária: '+fmt(r.requiredRate)+' pedidos/h. Gargalo: '+data.stages.filter((s,i)=>r.capacities[i]===r.capacity).map(stageName).join(', ')+'.');
}
function drawBacklog(r){
  const max=Math.max(100,Math.ceil(Math.max(...r.rows.map(x=>x.backlog))*1.15/100)*100);
  const ticks=[max,max*.75,max*.5,max*.25,0];
  $('backlog-chart').innerHTML='<div class="axis">'+ticks.map(n=>'<span>'+fmt(n)+'</span>').join('')+'</div><div class="bars backlog-bars">'+r.rows.map(x=>'<div class="bar-group"><div class="bar saldo'+(x.hour===17?' end':'')+'" style="height:'+(100*x.backlog/max)+'%" title="'+dateLabel(x.hour+1)+' · '+fmt(x.backlog)+' pedidos"><span class="bar-value">'+fmt(x.backlog)+'</span></div></div>').join('')+'</div><div></div><div class="xlabels">'+r.rows.map(x=>'<span>'+String(x.hour+1).padStart(2,'0')+'h</span>').join('')+'</div>';
  $('backlog-chart').setAttribute('aria-label','Saldo ao final da hora: '+r.rows.map(x=>dateLabel(x.hour+1)+': '+fmt(x.backlog)).join('; '));
}
function drawStaffing(r){
  $('staff-summary').innerHTML=data.stages.map((s,i)=>{const gap=Math.max(0,r.requiredPeople[i]-config.people[i]);return '<tr><td>'+s.name+'</td><td>'+config.people[i]+'</td><td>'+r.requiredPeople[i]+'</td><td class="'+(gap?'negative':'positive')+'">'+(gap?'+'+gap:'0')+'</td></tr>'}).join('');
  $('staff-total').innerHTML='<tr><td>Total</td><td>'+sum(config.people)+'</td><td>'+sum(r.requiredPeople)+'</td><td class="'+(r.extra?'negative':'positive')+'">+'+r.extra+'</td></tr>';
}
function drawTable(r){
  $('hour-rows').innerHTML=r.rows.map(x=>'<tr><td>'+dateLabel(x.hour)+'–'+dateLabel(x.hour+1)+'</td><td>'+fmt(x.demand)+'</td><td>'+fmt(x.available)+'</td><td>'+fmt(x.capacity)+'</td><td>'+fmt(x.shipped)+'</td><td><b>'+fmt(x.backlog)+'</b></td><td><span class="status '+(!x.backlog?'ok':'')+'">'+(!x.backlog?'Sem saldo':x.hour===17?'Risco no corte':'Saldo em fila')+'</span></td></tr>').join('');
  $('hour-total').innerHTML='<tr><td>Total / corte</td><td>'+fmt(sum(r.rows.map(x=>x.demand)))+'</td><td>—</td><td>'+fmt(r.capacity*r.rows.length)+'</td><td>'+fmt(r.shipped)+'</td><td>'+fmt(r.backlog)+'</td><td>'+(!r.backlog?'Meta atendida':'Risco de atraso')+'</td></tr>';
}
function render(remote=null){
  current=remote || simulate(data,config);const r=current, team=sum(config.people), capTotal=r.capacity*r.rows.length, extras=r.extra, isBase=config.growth===0&&config.efficiency===85&&config.people.every((p,i)=>p===baseConfig.people[i]);
  const baseStaff=config.people.every((p,i)=>p===baseConfig.people[i]);
  $('scenario-select').value=isBase?'base':baseStaff&&config.growth===20&&config.efficiency===85?'peak':baseStaff&&config.growth===0&&config.efficiency===75?'low':'custom';
  put('filter-efficiency',config.efficiency+'%');
  put('opening-backlog',fmt(data.initial_backlog)+' pedidos');
  put('quality',fmt(data.quality.accepted)+' registros aceitos, '+fmt(data.quality.rejected)+' rejeitados');
  put('scenario-label',isBase?'Cenário base':'Cenário simulado');
  put('total',fmt(r.total));put('total-note',fmt(data.initial_backlog)+' saldo inicial + '+fmt(r.total-data.initial_backlog)+' entradas');
  put('capacity-total',fmt(capTotal));put('capacity-note',fmt(r.capacity)+' pedidos/h · limite teórico');
  put('coverage',pct(r.coverage));$('coverage-bar').style.width=(r.coverage||0)+'%';put('coverage-note',fmt(r.shipped)+' pedidos previstos');
  put('backlog',fmt(r.backlog));put('risk-note',r.backlog?'Pedidos com risco de atraso':'Nenhuma pendência prevista');
  $('risk-kpi').classList.toggle('risk',r.backlog>0);$('risk-kpi').classList.toggle('good',r.backlog===0);
  put('total-team',fmt(team));put('team-note',extras?'+'+extras+' colaboradores necessários':'Equipe suficiente para o cenário');
  $('decision').classList.toggle('good',r.backlog===0);
  put('decision-symbol',r.backlog?'!':'✓');
  put('decision-title',r.backlog?'Atenção: risco de atraso no corte':'Corte de expedição atendido na projeção');
  const projection=simulate(data,{...config,people:config.people.map((p,i)=>Math.max(p,r.requiredPeople[i]))});
  put('decision-text',r.backlog?'Com a equipe atual, '+fmt(r.backlog)+' pedidos podem ficar pendentes. Reforço de '+extras+' colaboradores eleva a projeção para '+pct(projection.coverage)+'.':'A equipe atende toda a demanda até as 18h, nas premissas simuladas. Monitore a evolução da fila e a eficiência.');
  put('go-sim',r.backlog?'Simular reforço':'Ajustar cenário');
  $('growth').value=config.growth;$('efficiency').value=config.efficiency;put('growth-value',(config.growth>0?'+':'')+config.growth+'%');put('efficiency-value',config.efficiency+'%');
  data.stages.forEach((s,i)=>{const el=$('staff-'+i);if(document.activeElement!==el || Number(el.value)!==config.people[i] || el.value==='')el.value=config.people[i]});
  [['preset-base',0,85],['preset-peak',20,85],['preset-low',0,75]].forEach(([id,g,e])=>$(id).classList.toggle('active',config.growth===g&&config.efficiency===e&&config.people.every((p,i)=>p===baseConfig.people[i])));
  const fields={total:r.total,team,cap:r.capacity,shipped:r.shipped,coverage:pct(r.coverage),backlog:r.backlog};
  const base={total:baseline.total,team:sum(baseConfig.people),cap:baseline.capacity,shipped:baseline.shipped,coverage:pct(baseline.coverage),backlog:baseline.backlog};
  Object.keys(fields).forEach(k=>{put('base-'+k,typeof base[k]==='number'?fmt(base[k]):base[k]);put('sim-'+k,typeof fields[k]==='number'?fmt(fields[k]):fields[k])});
  $('sim-backlog').className=r.backlog<baseline.backlog?'positive':r.backlog>baseline.backlog?'negative':'';
  $('sim-coverage').className=r.coverage>baseline.coverage?'positive':r.coverage<baseline.coverage?'negative':'';
  put('recommend-extra',extras?'+'+extras+' pessoas':'Sem reforço');
  put('recommend-text',extras?'Equipe mínima necessária por etapa para a demanda e eficiência selecionadas. O botão adiciona pessoas onde faltam, sem retirar as excedentes.':'A equipe alocada já comporta o cenário. Veja o mínimo teórico por etapa.');
  $('recommend-staff').innerHTML=data.stages.map((s,i)=>'<div><small>'+s.name+'</small><b>'+r.requiredPeople[i]+'</b></div>').join('');
  $('apply').disabled=extras===0;
  drawChart(r);drawStages(r);drawBacklog(r);drawStaffing(r);drawTable(r);
  if(!remote) window.PlanningAPI.update(config,data,result=>render(result),state=>{
    put('api-status',({checking:'API: conectando',online:'API: conectada',local:'API: cálculo local'})[state]);
    $('api-status').dataset.state=state;
  });
}
function exportCsv(){
  const rows=[['Cenário simulado','Data',data.scenario_date],['Eficiência (%)',config.efficiency],['Variação das entradas (%)',config.growth],['Saldo inicial',data.initial_backlog],['Equipe',...config.people],['Etapas',...data.stages.map(stageName)],[],['Intervalo','Entradas','Disponíveis','Capacidade','Expedição prevista','Saldo final'],...current.rows.map(r=>[dateLabel(r.hour)+'–'+dateLabel(r.hour+1),r.demand,r.available,r.capacity,r.shipped,r.backlog]),['Total / corte',sum(current.rows.map(r=>r.demand)),'',current.capacity*current.rows.length,current.shipped,current.backlog]];
  const csv='\uFEFF'+rows.map(r=>r.join(';')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
  const a=document.createElement('a');a.href=url;a.download='planejamento-operacional-cenario.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function showScreen(screen){
  if(!['overview','simulator','hourly','history','method'].includes(screen))return;
  if(location.hash!=='#'+screen)history.replaceState(null,'','#'+screen);
  ['overview','simulator','hourly','history','method'].forEach(id=>$(id).hidden=id!==screen);
  document.querySelectorAll('.nav-link').forEach(a=>{
    const active=a.getAttribute('href')==='#'+screen;
    a.classList.toggle('active',active);
    if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
  });
}
const isoDate=d=>/^\d{4}-\d{2}-\d{2}$/.test(d);
const brDate=d=>String(d).split('-').reverse().join('/');
let dataRevision=0, historyRows=[], databaseMode='local';
function validData(d){
  const names=['Separação','Conferência','Expedição'];
  return d && d.source==='synthetic' && isoDate(d.scenario_date) &&
    typeof d.generated_at==='string' && Number.isFinite(Date.parse(d.generated_at)) &&
    d.snapshot==='10:00' && d.cutoff==='18:00' && d.efficiency===85 &&
    Array.isArray(d.arrivals) && d.arrivals.length===8 &&
    [d.initial_backlog,...d.arrivals].every(n=>Number.isInteger(n)&&n>=0) &&
    Array.isArray(d.stages) && d.stages.length===3 && d.stages.every((s,i)=>s.name===names[i] &&
      Number.isInteger(s.people)&&s.people>=0&&s.people<=200&&Number.isInteger(s.rate)&&s.rate>0) &&
    d.quality && d.quality.accepted===d.initial_backlog+sum(d.arrivals) &&
    Number.isInteger(d.quality.rejected)&&d.quality.rejected>=0;
}
function setData(d){
  window.PlanningAPI.cancel();
  data=d;baseConfig={growth:0,efficiency:d.efficiency,people:d.stages.map(s=>s.people)};
  baseline=simulate(d,baseConfig);config={...baseConfig,people:[...baseConfig.people]};
  staffControls();render();
  put('data-updated','Gerado em '+new Date(d.generated_at).toLocaleString('pt-BR',{timeZone:'America/Recife'}));
}
function historyTable(){
  const body=$('history-rows');body.replaceChildren();
  for(const day of historyRows){
    const tr=document.createElement('tr');
    const td=document.createElement('td'), btn=document.createElement('button');
    btn.type='button';btn.className='history-date';btn.textContent=brDate(day.scenario_date);
    btn.addEventListener('click',()=>{showScreen('overview');loadData(day.scenario_date)});
    td.append(btn);tr.append(td);
    for(const [key,val] of [['demand',fmt(day.demand)],['capacity',fmt(day.capacity)],['shipped',fmt(day.shipped)],['backlog',fmt(day.backlog)],['coverage',pct(day.coverage===null?null:Number(day.coverage))]]){
      const cell=document.createElement('td');cell.textContent=val;
      if(key==='backlog'&&day.backlog>0)cell.className='history-risk';tr.append(cell);
    }
    body.append(tr);
  }
  put('history-message',historyRows.length+' data(s) disponíveis · '+(databaseMode==='postgresql'?'Gold / PostgreSQL':'snapshot de demonstração'));
}
async function loadData(requested=null){
  const id=++dataRevision;const selector=$('date-select');selector.disabled=true;
  $('reload-data').disabled=true;put('data-status','Consultando histórico...');
  try{
    const h=await window.PlanningAPI.history();
    if(id!==dataRevision)return;
    if(h.source!=='synthetic'||!['postgresql','static'].includes(h.storage)||!Array.isArray(h.days)||!h.days.length||!h.days.every(x=>isoDate(x.scenario_date)&&x.source==='synthetic'&&['demand','capacity','shipped','backlog'].every(k=>Number.isInteger(x[k])&&x[k]>=0)&&x.demand===x.shipped+x.backlog))throw Error('Histórico inválido');
    const d=await window.PlanningAPI.snapshot(requested);
    if(id!==dataRevision)return;
    if(!validData(d)||(requested&&d.scenario_date!==requested))throw Error('Snapshot inválido');
    historyRows=h.days;databaseMode=h.storage;
    selector.replaceChildren(...h.days.map(x=>new Option(brDate(x.scenario_date),x.scenario_date)));
    if(!h.days.some(x=>x.scenario_date===d.scenario_date))selector.add(new Option(brDate(d.scenario_date),d.scenario_date));
    selector.value=d.scenario_date;
    setData(d);historyTable();
    put('data-status',databaseMode==='postgresql'?'Gold / PostgreSQL · dados simulados':'Snapshot estático · dados simulados');
    return databaseMode==='postgresql';
  }catch(err){
    if(id!==dataRevision)return;
    selector.value=data.scenario_date;
    put('data-status','Banco indisponível · mantendo cenário de '+brDate(data.scenario_date));
    put('history-message','Não foi possível atualizar o histórico. Nenhuma data nova foi fabricada.');
  }finally{
    if(id===dataRevision){selector.disabled=historyRows.length===0;$('reload-data').disabled=false;}
  }
}
controls();render();showScreen(['overview','simulator','hourly','history','method'].includes(location.hash.slice(1))?location.hash.slice(1):'overview');
put('data-updated','Gerado em '+new Date(data.generated_at).toLocaleString('pt-BR',{timeZone:'America/Recife'}));
loadData();

let pipelineBusy=false;
$('run-pipeline').addEventListener('click',async()=>{
  if(pipelineBusy)return;
  pipelineBusy=true;
  const button=$('run-pipeline'), feedback=$('pipeline-feedback');
  button.disabled=true;button.textContent='Executando...';
  feedback.dataset.state='running';feedback.setAttribute('aria-busy','true');
  put('pipeline-status','Executando pipeline · validando e consolidando os cenários simulados no banco...');
  try {
    const out=await window.PlanningAPI.runPipeline();
    put('pipeline-status','Pipeline concluído · consultando os dados atualizados...');
    const refreshed=await loadData();
    const time=new Date(out.completed_at).toLocaleString('pt-BR',{timeZone:'America/Recife'});
    if(!refreshed){
      feedback.dataset.state='warning';
      put('pipeline-status','Pipeline concluído em '+time+', mas não foi possível confirmar a atualização do painel. Use Atualizar dados.');
    } else {
      feedback.dataset.state='success';
      put('pipeline-status',(out.days_inserted?out.days_inserted+' cenário(s) gerado(s)':'Base já atualizada · nenhum registro duplicado')+' · Execução conferida em '+time);
    }
  } catch(error){
    feedback.dataset.state='error';
    put('pipeline-status',error.message||'Não foi possível confirmar a execução. Atualize os dados para conferir.');
  } finally {
    pipelineBusy=false;button.disabled=false;button.textContent='Executar pipeline';
    feedback.setAttribute('aria-busy','false');
  }
});

async function checkPipelineAvailability(){
  const button=$('run-pipeline');button.disabled=true;
  try {
    const state=await window.PlanningAPI.pipelineStatus();
    if(state.enabled===true&&state.source==='synthetic'){
      button.disabled=false;
    } else {
      $('pipeline-feedback').dataset.state='warning';
      put('pipeline-status','Prévia visual · execução do pipeline ainda não habilitada neste ambiente.');
      button.title='A conexão de execução precisa ser habilitada no ambiente de teste.';
    }
  } catch(error){
    $('pipeline-feedback').dataset.state='warning';
    put('pipeline-status','Não foi possível verificar a disponibilidade do pipeline. Recarregue a página para tentar novamente.');
  }
}
checkPipelineAvailability();
