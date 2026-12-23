const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const {readSnapshot,buildTables,csv}=require('./export.cjs');
const data=readSnapshot(),t=buildTables(data);
test('chaves únicas e relacionamento íntegro entre tabelas',()=>{
  assert.equal(t.dim_cenario.length,4);assert.equal(t.dim_etapa.length,3);
  assert.equal(t.fato_hora.length,32);assert.equal(t.fato_equipe.length,12);
  const ids=new Set(t.dim_cenario.map(x=>x.cenario_id)), etapas=new Set(t.dim_etapa.map(x=>x.etapa_id));
  assert.equal(ids.size,4);assert.equal(etapas.size,3);
  assert.equal(new Set(t.fato_hora.map(x=>x.cenario_id+':'+x.hora_indice)).size,32);
  assert.equal(new Set(t.fato_equipe.map(x=>x.cenario_id+':'+x.etapa_id)).size,12);
  assert.ok(t.fato_hora.every(x=>ids.has(x.cenario_id)));
  assert.ok(t.fato_equipe.every(x=>ids.has(x.cenario_id)&&etapas.has(x.etapa_id)));
});
test('indicadores reconciliam com a versão web',()=>{
  for(const [id,expected] of Object.entries({
    BASE:[3240,2448,792,22], BASE_DIM:[3240,3240,0,29],
    PICO20:[3840,2448,1392,22], PICO20_DIM:[3840,3840,0,34]
  })){
    const s=t.dim_cenario.find(x=>x.cenario_id===id);
    const rows=t.fato_hora.filter(x=>x.cenario_id===id),staff=t.fato_equipe.filter(x=>x.cenario_id===id);
    let opening=s.saldo_inicial;
    for(const r of rows){
      assert.equal(r.saldo_abertura,opening);
      assert.equal(r.disponiveis,opening+r.entradas);
      assert.equal(r.saldo_fechamento,r.disponiveis-r.expedidos_projetados);
      assert.equal(r.capacidade_pedidos,Math.min(...staff.map(x=>x.capacidade_efetiva_pedidos_h)));
      assert.ok(r.expedidos_projetados<=r.capacidade_pedidos);
      opening=r.saldo_fechamento;
    }
    const sum=(rows,k)=>rows.reduce((a,r)=>a+r[k],0);
    assert.deepEqual([s.saldo_inicial+sum(rows,'entradas'),sum(rows,'expedidos_projetados'),opening,sum(staff,'equipe')],expected);
  }
});
test('CSV versionados correspondem exatamente ao snapshot',()=>{
  for(const [name,rows] of Object.entries(t)) assert.equal(fs.readFileSync(path.join(__dirname,'data',name+'.csv'),'utf8'),csv(rows));
});
