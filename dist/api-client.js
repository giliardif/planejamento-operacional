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
  async function get(path){
    const ctl=new AbortController(), t=setTimeout(()=>ctl.abort(),45000);
    try{
      const response=await fetch(path,{signal:ctl.signal,cache:'no-store'});
      if(!response.ok)throw Error('Dados indisponíveis');
      return await response.json();
    }finally{clearTimeout(t)}
  }
  root.PlanningAPI={update,cancel,history:()=>get('/api/v1/history'),
    snapshot:date=>get('/api/v1/snapshot'+(date?'?date='+encodeURIComponent(date):''))};
})(window);
