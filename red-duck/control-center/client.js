/* Staging: no network calls until endpoint configured AND user explicitly opts in.
   Call RedDuckStats.configure(url), consentUI(container), event(name, code), feedbackUI(container).
   Integrate only after remote Worker acceptance tests. */
(function(){
 'use strict';
 const KEY='red-duck-stat-consent-v1';
 let endpoint='',timer=0,consent=false,id='',local={};
 try{local=JSON.parse(localStorage.getItem(KEY)||'{}')||{};if(typeof local!=='object')local={};consent=local.consent===true;id=/^[a-f0-9]{32}$/.test(local.id||'')?local.id:''}catch{}
 const platform=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)?'iPhone':/Android/i.test(navigator.userAgent)?'Android':/Windows|Macintosh|Linux/.test(navigator.userAgent)?'Desktop':'Other';
 const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,'0')).join('');
 function store(){try{localStorage.setItem(KEY,JSON.stringify(local));return true}catch{return false}}
 function el(tag,t){const x=document.createElement(tag);if(t!==undefined)x.textContent=t;return x}
 async function post(path,data){if(!endpoint)return false;try{const r=await fetch(endpoint+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),cache:'no-store',signal:AbortSignal.timeout(10000)});return r.ok}catch{return false}}
 const allowed=new Set(['heartbeat','save_ok','voice_ok','voice_error','category_changed']);
 const errors=new Set(['busy','silent','permission','network','unsupported','timeout','noresult','other']);
 function event(event,code){if(!endpoint||!consent||!id||!allowed.has(event))return Promise.resolve(false);return post('/event',{id,consent:true,event,platform:platform(),version:'0.6.6',...(event==='voice_error'?{code:errors.has(code)?code:'other'}:{})})}
 function heartbeat(){if(consent&&!document.hidden)event('heartbeat')}
 function start(){clearInterval(timer);if(consent&&endpoint&&id){heartbeat();timer=setInterval(heartbeat,60000)}}
 function configure(url){try{const u=new URL(url);if(u.protocol!=='https:'||!u.hostname.endsWith('.workers.dev')||u.username||u.password||u.port)throw Error();endpoint=u.origin;start();return true}catch{return false}}
 function enable(){if(!endpoint)return false;id=id||uid();consent=true;local.id=id;local.consent=true;local.since=local.since||Date.now();if(!store()){consent=false;id='';local={};return false}start();return true}
 function disable(){consent=false;local.consent=false;clearInterval(timer);store()}
 async function forget(){disable();if(id&&!await post('/forget',{id}))return false;id='';local={};try{localStorage.removeItem(KEY)}catch{}return true}
 function consentUI(b){const title=el('h3','ช่วยเรดเป็ดพัฒนา (ไม่บังคับ)'),desc=el('p','ยินยอมส่งรหัสเบราว์เซอร์สุ่ม ประเภทอุปกรณ์ เวอร์ชัน จำนวนครั้งใช้งานและรหัสปัญหา เพื่อพัฒนาเว็บ ไม่ส่งยอดเงิน รายการบัญชี หรือไฟล์เสียง เก็บสถิติไม่เกินประมาณ 90 วัน ปิดได้ทุกเวลา'),toggle=el('button',consent?'หยุดส่งสถิติ':'ยินยอมส่งสถิติ'),erase=el('button','ลบสถิติที่เคยส่ง'),status=el('p',endpoint?(consent?'กำลังอนุญาตส่งสถิติ':'ยังไม่ยินยอม'):'ระบบสถิติยังไม่เชื่อมต่อ');
 toggle.type=erase.type='button';toggle.disabled=!endpoint;erase.disabled=!endpoint||!id;status.setAttribute('role','status');toggle.onclick=()=>{if(consent){disable();status.textContent='หยุดส่งสถิติแล้ว'}else{status.textContent=enable()?'เปิดส่งสถิติแล้ว':'เปิดไม่ได้ ยังไม่มีการส่งสถิติ'}toggle.textContent=consent?'หยุดส่งสถิติ':'ยินยอมส่งสถิติ';erase.disabled=!id};erase.onclick=async()=>{erase.disabled=true;const ok=await forget();status.textContent=ok?'ลบข้อมูลสถิติที่ผูกกับรหัสนี้แล้ว':'หยุดส่งแล้ว แต่ยังลบจากเซิร์ฟเวอร์ไม่ได้ กรุณาลองใหม่';toggle.textContent='ยินยอมส่งสถิติ';erase.disabled=ok};b.append(title,desc,toggle,erase,status)}
 function feedbackUI(b){let stars=0;const title=el('h3','เป็ดทำงานดีไหม?'),desc=el('p','ให้ดาวและเขียนความคิดเห็นได้โดยสมัครใจ ไม่ต้องใส่ชื่อ เบอร์โทร ยอดเงิน หรือข้อมูลส่วนตัว'),row=el('div'),input=el('textarea'),status=el('p'),send=el('button','ส่งความคิดเห็น'),buttons=[];row.style.display='flex';row.style.gap='4px';row.setAttribute('role','group');row.setAttribute('aria-label','ให้คะแนนดาว');
 for(let i=1;i<=5;i++){const x=el('button','☆');x.type='button';x.setAttribute('aria-label',i+' ดาว');x.setAttribute('aria-pressed','false');x.style.flex='1';x.style.minHeight='44px';x.style.fontSize='24px';x.onclick=()=>{stars=i;buttons.forEach((n,j)=>{n.textContent=j<i?'★':'☆';n.setAttribute('aria-pressed',String(j<i))});send.disabled=!endpoint};buttons.push(x);row.append(x)}
 input.maxLength=500;input.rows=3;input.placeholder='อยากให้เป็ดปรับปรุงอะไร? (ไม่บังคับ)';input.setAttribute('aria-label','ความคิดเห็น');send.type='button';send.disabled=true;status.setAttribute('role','status');if(!endpoint)status.textContent='ยังไม่เปิดระบบรับความคิดเห็น';send.onclick=async()=>{if(!stars||!endpoint)return;send.disabled=true;const feedbackId=id||uid();if(!id){id=feedbackId;local.id=id;if(!store()){status.textContent='ยังส่งไม่ได้ เพราะจัดเก็บรหัสสำหรับลบความคิดเห็นไม่ได้';send.disabled=false;return}}const ok=await post('/feedback',{id:feedbackId,consent:true,platform:platform(),stars,comment:input.value.trim()});if(ok){local.lastFeedback=Date.now();store();status.textContent='ขอบคุณที่ช่วยให้เป็ดเก่งขึ้น';input.value='';buttons.forEach(x=>x.disabled=true);input.disabled=true}else{status.textContent='ส่งไม่สำเร็จ กรุณาลองใหม่';send.disabled=false}};b.append(title,desc,row,input,send,status)}
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)heartbeat()});window.addEventListener('pagehide',()=>clearInterval(timer));window.addEventListener('pageshow',start);
 window.RedDuckStats=Object.freeze({configure,consentUI,feedbackUI,event,enabled:()=>!!endpoint&&consent});
})();
