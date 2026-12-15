const ORIGIN='https://jilapot-cloud.github.io';
const DAY=86400000;
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Methods':'GET,POST,OPTIONS','Access-Control-Allow-Headers':'Content-Type,Authorization','Vary':'Origin','X-Content-Type-Options':'nosniff'}});
const validId=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
const day=t=>new Date(t+7*3600000).toISOString().slice(0,10);
const platform=s=>['iPhone','Android','Desktop','Other'].includes(s)?s:'Other';
const allowedEvents=new Set(['heartbeat','save_ok','voice_ok','voice_error','category_changed']);
const allowedErrors=new Set(['busy','silent','permission','network','unsupported','timeout','noresult','other']);
async function authorized(req,env){const key=env.ADMIN_TOKEN;if(typeof key!=='string'||key.length<32)return false;const auth=req.headers.get('Authorization')||'';if(auth.length>512)return false;const enc=new TextEncoder();const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(auth))),b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode('Bearer '+key)));let v=0;for(let i=0;i<a.length;i++)v|=a[i]^b[i];return v===0}
async function smallBody(req){const reader=req.body?.getReader();if(!reader)throw Error('body');let size=0,parts=[];try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>4096){await reader.cancel();throw Error('too large')}parts.push(r.value)}}finally{reader.releaseLock()}const bytes=new Uint8Array(size);let offset=0;for(const p of parts){bytes.set(p,offset);offset+=p.length}return JSON.parse(new TextDecoder().decode(bytes))}
export default {async fetch(req,env){
 const url=new URL(req.url),origin=req.headers.get('Origin');
 if(origin&&origin!==ORIGIN)return reply({error:'origin'},403);
 if(req.method==='OPTIONS')return reply({},200);
 if(!env.DB)return reply({error:'database not configured'},503);
 try{
 const now=Date.now(),today=day(now);
 if(url.pathname==='/admin/summary'&&req.method==='GET'){
  if(!await authorized(req,env))return reply({error:'unauthorized'},401);
  const results=await env.DB.batch([
   env.DB.prepare('SELECT COUNT(*) AS n FROM visitors WHERE last_seen>=?').bind(now-120000),
   env.DB.prepare('SELECT COUNT(*) AS n FROM visitors'),
   env.DB.prepare('SELECT COUNT(*) AS n FROM visitors WHERE first_day=?').bind(today),
   env.DB.prepare('SELECT day,COUNT(*) AS users,SUM(save_ok) AS saves,SUM(voice_ok) AS voice_ok,SUM(voice_error) AS voice_error,SUM(category_changed) AS category_changed FROM daily WHERE day>=? GROUP BY day ORDER BY day').bind(day(now-29*DAY)),
   env.DB.prepare('SELECT platform,COUNT(*) AS n FROM visitors GROUP BY platform'),
   env.DB.prepare('SELECT stars,COUNT(*) AS n FROM feedback GROUP BY stars ORDER BY stars DESC'),
   env.DB.prepare('SELECT day,platform,stars,comment FROM feedback ORDER BY created DESC LIMIT 50'),
   env.DB.prepare('SELECT code,SUM(n) AS n FROM errors WHERE day>=? GROUP BY code ORDER BY n DESC').bind(day(now-6*DAY))
  ]);
  return reply({online:results[0].results[0].n,visitors:results[1].results[0].n,new_today:results[2].results[0].n,daily:results[3].results,platforms:results[4].results,ratings:results[5].results,feedback:results[6].results,errors:results[7].results,as_of:now,retention_days:90});
 }
 if(req.method!=='POST'||!['/event','/feedback','/forget'].includes(url.pathname))return reply({error:'not found'},404);
 if(origin!==ORIGIN)return reply({error:'origin required'},403);
 let b;try{b=await smallBody(req)}catch{return reply({error:'invalid body'},400)}
 if(!b||typeof b!=='object'||!validId(b.id))return reply({error:'invalid id'},400);
 if(url.pathname==='/forget'){
  await env.DB.batch([env.DB.prepare('DELETE FROM daily WHERE id=?').bind(b.id),env.DB.prepare('DELETE FROM visitors WHERE id=?').bind(b.id),env.DB.prepare('DELETE FROM feedback WHERE id=?').bind(b.id),env.DB.prepare('DELETE FROM errors WHERE id=?').bind(b.id)]);return reply({ok:true});
 }
 if(url.pathname==='/feedback'){
  if(b.consent!==true||!Number.isInteger(b.stars)||b.stars<1||b.stars>5||typeof b.comment!=='string'||b.comment.length>500)return reply({error:'invalid feedback'},400);
  // One review per browser per day; later reviews are retained.
  await env.DB.prepare('INSERT INTO feedback(id,day,platform,stars,comment,created) VALUES(?,?,?,?,?,?) ON CONFLICT(id,day) DO UPDATE SET stars=excluded.stars,comment=excluded.comment,created=excluded.created').bind(b.id,today,platform(b.platform),b.stars,b.comment,now).run();return reply({ok:true});
 }
 if(b.consent!==true||!allowedEvents.has(b.event))return reply({error:'invalid event'},400);
 const p=platform(b.platform),v=typeof b.version==='string'&&/^\d{1,2}\.\d{1,2}\.\d{1,2}$/.test(b.version)?b.version:'unknown';
 if(b.event==='heartbeat'){
  // Avoid duplicate writes from repeated tabs within a short window.
  const prior=await env.DB.prepare('SELECT last_seen FROM visitors WHERE id=?').bind(b.id).first();
  if(prior&&prior.last_seen>now-45000&&day(prior.last_seen)===today)return reply({ok:true});
 }
 const column=b.event==='heartbeat'?null:b.event;
 const writes=[env.DB.prepare('INSERT INTO visitors(id,first_day,last_seen,platform,version) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET last_seen=excluded.last_seen,platform=excluded.platform,version=excluded.version').bind(b.id,today,now,p,v),
 env.DB.prepare('INSERT INTO daily(id,day,save_ok,voice_ok,voice_error,category_changed) VALUES(?,?,?,?,?,?) ON CONFLICT(id,day) DO UPDATE SET save_ok=MIN(500,save_ok+excluded.save_ok),voice_ok=MIN(500,voice_ok+excluded.voice_ok),voice_error=MIN(500,voice_error+excluded.voice_error),category_changed=MIN(500,category_changed+excluded.category_changed)').bind(b.id,today,+(column==='save_ok'),+(column==='voice_ok'),+(column==='voice_error'),+(column==='category_changed'))];
 if(column==='voice_error'){const code=allowedErrors.has(b.code)?b.code:'other';writes.push(env.DB.prepare('INSERT INTO errors(id,day,code,n) VALUES(?,?,?,1) ON CONFLICT(id,day,code) DO UPDATE SET n=MIN(500,n+1)').bind(b.id,today,code))}
 await env.DB.batch(writes);return reply({ok:true});
 }catch{return reply({error:'service unavailable'},503)}
},async scheduled(_event,env,ctx){const cutoff=day(Date.now()-90*DAY);ctx.waitUntil(env.DB.batch([env.DB.prepare('DELETE FROM daily WHERE day<?').bind(cutoff),env.DB.prepare('DELETE FROM errors WHERE day<?').bind(cutoff),env.DB.prepare('DELETE FROM feedback WHERE day<?').bind(cutoff),env.DB.prepare('DELETE FROM visitors WHERE last_seen<?').bind(Date.now()-90*DAY)]))}};
