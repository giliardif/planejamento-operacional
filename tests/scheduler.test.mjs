import test from 'node:test';
import assert from 'node:assert/strict';
import handler,{parseSchedule} from '../functions/dailyetl/index.mjs';
const body={version:1,invocation_id:'test-id',trigger:{type:'schedule',name:'planning-daily-etl'},data:{scheduled_at:new Date().toISOString()}};
test('cron verifies protected invocation id and trigger name',()=>{
  assert.equal(parseSchedule(new Headers(),body),null);
  assert.equal(parseSchedule(new Headers({'x-neon-trigger-invocation-id':'wrong'}),body),null);
  const ok=parseSchedule(new Headers({'x-neon-trigger-invocation-id':'test-id'}),body);
  assert.match(ok.day,/^\d{4}-\d{2}-\d{2}$/);
  assert.equal(parseSchedule(new Headers({'x-neon-trigger-invocation-id':'test-id'}),{...body,trigger:{type:'schedule',name:'other'}}),null);
});
test('public request refused before database access',async()=>{
  const r=await handler.fetch(new Request('https://example.org/cron',{method:'POST',body:JSON.stringify(body)}));
  assert.equal(r.status,401)
});
