/* Preview: API via mesma origem (Render ou proxy do Vercel).
   O cálculo local mantém a interface utilizável durante cold start/offline. */
(function(root) {
  'use strict';
  let revision = 0, timer, controller;
  function update(config, snapshot, onResult, onStatus) {
    const id = ++revision;
    clearTimeout(timer);
    if (controller) controller.abort();
    onStatus('checking');
    const payload = {growth:config.growth,efficiency:config.efficiency,people:[...config.people]};
    timer = setTimeout(async () => {
      controller = new AbortController();
      const localController=controller;
      const timeout=setTimeout(()=>localController.abort(),12000);
      try {
        const dateQuery=snapshot.scenario_date?'?date='+encodeURIComponent(snapshot.scenario_date):'';
        const response=await fetch('/api/v1/simulate'+dateQuery,{method:'POST',
          headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),
          signal:localController.signal,cache:'no-store'});
        if (!response.ok) throw Error('API indisponível');
        const out=await response.json();
        if (id !== revision) return;
        if (out.source!=='synthetic' || out.snapshot_generated_at!==snapshot.generated_at ||
            JSON.stringify(out.config)!==JSON.stringify(payload) || !out.result ||
            !Array.isArray(out.result.rows) || out.result.rows.length!==snapshot.arrivals.length ||
            !Array.isArray(out.result.capacities) || !Array.isArray(out.result.requiredPeople) ||
            out.result.capacity<0 || out.result.shipped+out.result.backlog!==out.result.total) {
          throw Error('Resposta incompatível com a versão local');
        }
        onResult(out.result);onStatus('online');
      } catch(error) {
        if (id===revision) onStatus('local');
      } finally {clearTimeout(timeout)}
    },220)
  }
  function cancel(){ revision++;clearTimeout(timer);if(controller)controller.abort(); }
  async function runPipeline(){
    const ctl=new AbortController(), t=setTimeout(()=>ctl.abort(),65000);
    try {
      const response=await fetch('/api/v1/pipeline',{method:'POST',signal:ctl.signal,cache:'no-store'});
      if(response.status===409)throw Error('O pipeline já está em execução. Aguarde e atualize os dados.');
      if(response.status===503)throw Error('Execução indisponível neste ambiente. Tente novamente mais tarde.');
      if(!response.ok)throw Error('Não foi possível confirmar a execução. Atualize os dados antes de tentar novamente.');
      const out=await response.json();
      if(out.status!=='completed'||out.source!=='synthetic'||!Number.isInteger(out.days_inserted)||
         out.days_inserted<0||out.days_inserted>7||!Number.isFinite(Date.parse(out.completed_at)))throw Error('Resultado do pipeline inválido.');
      return out;
    } catch(error) {
      if(error.name==='AbortError')throw Error('Tempo de espera excedido. A execução pode continuar no servidor; atualize os dados para conferir.');
      throw error;
    } finally {clearTimeout(t)}
  }
  async function get(path){
    const ctl=new AbortController(), t=setTimeout(()=>ctl.abort(),45000);
    try{
      const response=await fetch(path,{signal:ctl.signal,cache:'no-store'});
      if(!response.ok)throw Error('Dados indisponíveis');
      return await response.json();
    }finally{clearTimeout(t)}
  }
  root.PlanningAPI={update,cancel,runPipeline,pipelineStatus:()=>get('/api/v1/pipeline'),history:()=>get('/api/v1/history'),
    snapshot:date=>get('/api/v1/snapshot'+(date?'?date='+encodeURIComponent(date):''))};
})(window);
