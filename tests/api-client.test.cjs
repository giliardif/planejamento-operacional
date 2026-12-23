const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(new URL('../dist/api-client.js','file://'+__filename),'utf8');
const snapshot = {generated_at:'snapshot-test',arrivals:[100]};
const cfg = {growth:0,efficiency:85,people:[12,6,4]};
const result={rows:[{hour:10}],capacities:[326,331,306],requiredPeople:[15,8,6],
              capacity:306,total:100,shipped:100,backlog:0};
function setup(fetch) {
  const sandbox={window:{},fetch,AbortController,clearTimeout,setTimeout};
  vm.runInNewContext(source,sandbox);
  return sandbox.window.PlanningAPI;
}
function response(body, overrides={}) {return {ok:true,json:async()=>({
  source:'synthetic',snapshot_generated_at:snapshot.generated_at,config:JSON.parse(body),result,...overrides})}}
function run(api,config=cfg) {
  return new Promise(resolve=>{
    let remote=null;
    api.update(config,snapshot,r=>{remote=r},s=>{if(s!=='checking')resolve({s,remote})});
  });
}
test('accepts matching API response',async()=>{
  const api=setup(async (url,options)=>{assert.equal(url,'/api/v1/simulate');return response(options.body)});
  const got=await run(api);assert.equal(got.s,'online');assert.equal(got.remote.total,100);
});
test('fallback when unavailable or mismatched snapshot',async()=>{
  for(const fetch of [async()=>{throw Error('offline')},async(_,options)=>response(options.body,{snapshot_generated_at:'old'})]){
    const got=await run(setup(fetch));assert.equal(got.s,'local');assert.equal(got.remote,null)
  }
});
test('discards out-of-order response after scenario change',async()=>{
  let initialSent;
  const sent=new Promise(r=>initialSent=r);
  const api=setup(async(_,options)=>{
    const body=JSON.parse(options.body);
    if(body.growth===0){initialSent();await new Promise(r=>setTimeout(r,400))}
    return response(options.body)
  });
  let oldApplied=false;
  api.update(cfg,snapshot,()=>{oldApplied=true},()=>{});
  await sent;
  const next=await run(api,{...cfg,growth:20});
  assert.equal(next.s,'online');
  await new Promise(r=>setTimeout(r,500));
  assert.equal(oldApplied,false);
});

test('pipeline uses POST and validates completed result',async()=>{
  const api=setup(async(url,options)=>{
    assert.equal(url,'/api/v1/pipeline');assert.equal(options.method,'POST');
    return {ok:true,json:async()=>({source:'synthetic',status:'completed',days_inserted:0,completed_at:'2026-12-23T15:00:00-03:00'})};
  });
  assert.equal((await api.runPipeline()).days_inserted,0);
});
test('pipeline conflict, failure and invalid result cannot become success',async()=>{
  for(const response of [{ok:false,status:409},{ok:false,status:503},{ok:true,json:async()=>({status:'running'})}]){
    await assert.rejects(setup(async()=>response).runPipeline());
  }
});
