// Neon Function: authenticated trigger only. All persistent writes run as a dedicated ETL role.
export function parseSchedule(headers, body) {
  const id=headers.get('x-neon-trigger-invocation-id');
  if(!id || id!==body?.invocation_id || id.length>200) return null;
  if(body.version!==1 || body.trigger?.type!=='schedule' || body.trigger?.name!=='planning-daily-etl') return null;
  const timestamp=Date.parse(body.data?.scheduled_at);
  if(!Number.isFinite(timestamp)||Math.abs(Date.now()-timestamp)>7*86400000) return null;
  const day=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Recife',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(timestamp));
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return {day,id};
}
export async function execute(day,id) {
  const conn=process.env.PLANNING_ETL_URL;
  if(!conn) throw Error('Missing ETL configuration');
  const host=new URL(conn).hostname;
  // Neon SQL-over-HTTP proxy; parameterized, fixed query, separate DB role.
  const endpoint='https://api.'+host.split('.').slice(1).join('.')+'/sql';
  const res=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',
    'Neon-Connection-String':conn,'Neon-Raw-Text-Output':'true','Neon-Array-Mode':'false'},
    body:JSON.stringify({query:'SELECT planning_control.run_daily($1::date,$2::text) AS days_inserted',params:[day,id]}),
    signal:AbortSignal.timeout(60000)});
  if(!res.ok) throw Error('ETL SQL request failed: '+res.status);
  const result=await res.json();
  const count=Number(result.rows?.[0]?.days_inserted);
  if(!Number.isInteger(count)||count<0||count>7) throw Error('Unexpected ETL response');
  return count;
}
export default {async fetch(request){
  if(request.method!=='POST'||new URL(request.url).pathname!=='/cron')return new Response('Not found',{status:404});
  if(!request.headers.get('x-neon-trigger-invocation-id'))return new Response('Unauthorized',{status:401});
  let body;try{body=await request.json()}catch{return new Response('Bad request',{status:400})}
  const invocation=parseSchedule(request.headers,body);
  if(!invocation)return new Response('Unauthorized',{status:401});
  try{return Response.json({source:'synthetic',days_inserted:await execute(invocation.day,invocation.id)})}
  catch(error){console.error('Daily ETL failed:',error.message);return new Response('ETL failed',{status:503})}
}};
