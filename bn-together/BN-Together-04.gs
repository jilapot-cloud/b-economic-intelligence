// BN Together 0.4 — existing BN_DB_ID, additive columns only
const HOUR=3600000, KEEP=5*HOUR, ONLINE=60000;
function db_(){
  const id=PropertiesService.getScriptProperties().getProperty('BN_DB_ID');
  if(!id)throw Error('ตรวจ BN_DB_ID ให้ตรงกับ BN Together Database เดิม');
  return SpreadsheetApp.openById(id);
}
function json_(v){return ContentService.createTextOutput(JSON.stringify({version:4,...v})).setMimeType(ContentService.MimeType.JSON)}
function setupBN(){
  const db=db_();
  for(const [tab,base,more] of [
    ['ROOMS',5,['bnChat','bnPins']],['MEMBERS',5,['bnDevice','bnFix','bnTrail','bnPublic','bnLat','bnLng','bnGpsAt']],['REQUESTS',6,['bnDevice','bnName','bnOptions']]
  ]){
    const s=db.getSheetByName(tab), range=s.getRange(1,base+1,1,more.length);
    if(range.getValues()[0].some((v,i)=>v && v!==more[i]))throw Error('ตรวจหัวคอลัมน์ '+tab);
    range.setValues([more]);
  }
  if(!ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='bnSweep'))
    ScriptApp.newTrigger('bnSweep').timeBased().everyMinutes(10).create();
}
function bnSweep(){run_({action:'rooms'})}
function doGet(e){
  return json_(e?.parameter?.action==='rooms'?run_({action:'rooms'}):{app:'BN Together',status:'ONLINE'});
}
function doPost(e){
  try{return json_(run_(JSON.parse(e.postData.contents)))}
  catch(err){console.error(err.message);return json_({status:'ERROR'})}
}
function run_(d){
  const l=LockService.getScriptLock();
  if(!l.tryLock(8000))return {status:'BUSY'};
  try{return process_(db_(),d,Date.now())}
  finally{try{SpreadsheetApp.flush()}finally{l.releaseLock()}}
}
function process_(db,d,now){
  const uuid=()=>Utilities.getUuid(), a=d.action, date=new Date(now);
  const clean=(v,n=24)=>String(v||'').trim().slice(0,n);
  const valid=p=>p&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180;
  const load=(name,width)=>{
    const sheet=db.getSheetByName(name), data=sheet.getDataRange().getValues();
    if(data[0].length<width||!String(data[0][width-1]).startsWith('bn'))throw Error('Run setupBN first');
    return data.slice(1).map((r,i)=>{
      r.write=(start,...values)=>{
        r.splice(start,values.length,...values);
        sheet.getRange(i+2,start+1,1,values.length).setValues([values]);
      };
      return r;
    });
  };
  const rooms=load('ROOMS',7), members=load('MEMBERS',12);
  const age=m=>now-new Date(m[4]).getTime(), online=m=>age(m)<ONLINE;
  const group=r=>members.filter(m=>m[0]===r[0]&&m[3]==='ACTIVE');
  const retire=m=>m.write(3,'LEFT',date,'','','','','','','');
  function close(r){
    r.write(2,'','CLOSED',date,'','');
    group(r).forEach(retire);
  }
  function elect(r){
    const list=group(r);
    if(!list.length){close(r);return}
    const host=list.find(m=>m[1]===r[2]);
    if(!host||age(host)>=HOUR){
      const next=list.find(online);
      if(next)r.write(2,next[1]);
      else if(!host&&r[2])r.write(2,'');
    }
  }
  for(const r of rooms.filter(r=>r[3]==='OPEN')){
    for(const m of group(r)){
      if(!(age(m)<KEEP))retire(m);
      else if(!m[8])m.write(8,uuid());
    }
    elect(r);
  }
  if(a==='rooms')return {status:'OK',rooms:rooms.filter(r=>r[3]==='OPEN').map(r=>({
    roomId:r[0],name:r[1],online:group(r).filter(online).length,
    accepting:group(r).some(m=>m[1]===r[2]&&online(m))
  })).filter(r=>r.online)};
  const device=typeof d.device==='string'&&/^[a-f0-9-]{36}$/.test(d.device)?d.device:'';
  const nickname=clean(d.nickname);
  const taken=()=>members.find(m=>m[3]==='ACTIVE'&&device&&m[5]===device);
  const requests=()=>load('REQUESTS',9);
  const pending=q=>q[4]==='PENDING'&&q[5]>now;
  const add=(id,key,name,dev)=>db.getSheetByName('MEMBERS').appendRow([id,key,"'"+name,'ACTIVE',date,dev,'','',uuid()]);
  if(a==='createRoom'||a==='requestJoin'){
    if(!device)return {status:'UPDATE_REQUIRED'};
    const active=taken();
    if(active)return {status:'IN_ROOM',roomId:active[0],memberId:active[1],name:rooms.find(r=>r[0]===active[0])[1]};
    if(requests().some(q=>pending(q)&&q[6]===device))return {status:'BUSY'};
  }
  if(a==='createRoom'){
    const name=clean(d.name,32),roomId=uuid(),ownerId=uuid();
    if(!name)return {status:'INVALID_NAME'};
    db.getSheetByName('ROOMS').appendRow([roomId,"'"+name,ownerId,'OPEN',date,'','']);
    add(roomId,ownerId,nickname||'ผู้สร้าง',device);
    return {status:'OK',roomId,ownerId,name};
  }
  const r=rooms.find(r=>r[0]===d.roomId&&r[3]==='OPEN');
  if(!r)return {status:'ROOM_NOT_FOUND'};
  const list=group(r), me=list.find(m=>m[1]&&m[1]===(d.memberId||d.ownerId));
  const owner=()=>!!me&&r[2]===me[1];
  if(a==='requestJoin'){
    if(!list.some(m=>online(m)&&m[1]===r[2]))return {status:'HOST_OFFLINE'};
    if(requests().filter(q=>q[1]===r[0]&&pending(q)).length>=5)return {status:'BUSY'};
    const requestId=uuid(), memberId=uuid(), options=[];
    while(options.length<3){
      const v=String(Math.floor(Math.random()*1000)).padStart(3,'0');
      if(!options.includes(v))options.push(v);
    }
    const code=options[Math.floor(Math.random()*3)];
    db.getSheetByName('REQUESTS').appendRow([requestId,r[0],memberId,"'"+code,'PENDING',now+120000,device,"'"+(nickname||'สมาชิก'),JSON.stringify(options)]);
    return {status:'OK',requestId,memberId,code};
  }
  if(['joinStatus','cancel','approve'].includes(a)){
    const q=requests().find(q=>q[1]===r[0]&&q[0]===d.requestId);
    if(!q||!(a==='approve'?owner()&&device&&device===me[5]:q[2]===d.memberId&&device&&device===q[6]))return {status:'DENIED'};
    if(q[4]==='PENDING'&&!pending(q))q.write(4,'EXPIRED');
    if(pending(q)&&a==='cancel')q.write(4,'REJECTED');
    if(pending(q)&&a==='approve'){
      const ok=String(q[3]).padStart(3,'0')===d.code&&q[6]&&!members.some(m=>m[3]==='ACTIVE'&&m[5]===q[6]);
      if(ok)add(r[0],q[2],q[7],q[6]);
      q.write(4,ok?'APPROVED':'REJECTED');
    }
    return {status:q[4]};
  }
  if(!me||!device||me[5]&&me[5]!==device)return {status:'DENIED'};
  if(a==='closeRoom'&&owner()){close(r);return {status:'OK'}}
  if(a==='leaveRoom'){retire(me);elect(r);return {status:'OK'}}
  if(!['heartbeat','liveSync','pendingRequests'].includes(a))return {status:'DENIED'};
  if(!me[5]&&device&&taken())return {status:'IN_ROOM'};
  me.write(4,date,device||me[5]);
  elect(r);
  if(owner())r.write(4,date);
  const reqs=owner()?requests().filter(q=>q[1]===r[0]&&pending(q)&&q[8]).map(q=>({requestId:q[0],name:q[7],options:JSON.parse(q[8])})):[];
  if(a!=='liveSync')return {status:'OK',requests:reqs};
  if(nickname&&nickname!==me[2]){me.write(2,"'"+nickname);me[2]=nickname}
  const self=me[8],gps=d.gps, parse=(v,f)=>v?JSON.parse(v):f;
  if(gps===null)me.write(6,'','',self,'','','');
  else if(valid(gps)){
    const last=parse(me[6],{}),time=Math.min(now,Number(gps.time)||now);
    if(time>=(last.time||0)&&now-time<ONLINE){
      const fix={lat:gps.lat,lng:gps.lng,time,speed:Number.isFinite(gps.speed)?gps.speed:null,accuracy:Number(gps.accuracy)||0};
      const trail=d.track===true?parse(me[7],[]):[];
      if(d.track===true&&(!trail.length||time-trail[trail.length-1].time>=15000))trail.push(fix);
      me.write(6,JSON.stringify(fix),JSON.stringify(trail.slice(-120)),self,fix.lat,fix.lng,new Date(time));
    }
  }
  if(d.track===false&&me[7])me.write(7,'');
  let chat=parse(r[5],[]),pins=parse(r[6],[]);
  const message=clean(d.message,500);
  if(message&&!chat.some(c=>c.sender===self&&c.client===d.client&&d.client)){
    chat.push({id:uuid(),sender:self,name:me[2],message,time:now,client:clean(d.client,40)});
    chat=chat.slice(-50);
    r.write(5,JSON.stringify(chat));
  }
  if(d.pin){
    const p=d.pin,idx=pins.findIndex(z=>z.id===p.id);
    if(p.id&&(idx<0||(!owner()&&pins[idx].by!==self)))return {status:'DENIED_PIN'};
    if(p.remove&&idx>=0)pins.splice(idx,1);
    else{
      if(!valid(p)||!clean(p.name)||idx<0&&pins.length>=60)return {status:'INVALID_PIN'};
      pins[idx<0?pins.length:idx]={id:p.id||uuid(),by:idx<0?self:pins[idx].by,lat:p.lat,lng:p.lng,name:clean(p.name,60),icon:clean(p.icon,6),color:clean(p.color,7),note:clean(p.note,140),state:clean(p.state)};
    }
    r.write(6,JSON.stringify(pins));
  }
  return {status:'OK',self,owner:owner(),name:r[1],requests:reqs,chat,pins,now,
    members:list.map(m=>({id:m[8],name:m[2],owner:m[1]===r[2],online:online(m),seen:+new Date(m[4])})),
    gps:list.filter(m=>m[6]).map(m=>({...parse(m[6],{}),id:m[8],name:m[2],trail:parse(m[7],[])}))};
}
