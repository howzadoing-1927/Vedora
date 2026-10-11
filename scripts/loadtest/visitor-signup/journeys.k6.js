import http from 'k6/http';
import { setTimeout } from 'k6/timers';
import { SharedArray } from 'k6/data';
import { Trend, Rate } from 'k6/metrics';
const config=JSON.parse(open(__ENV.VISITOR_CONFIG));
const users=new SharedArray('visitor-cohort',()=>JSON.parse(open(__ENV.VISITOR_USERS)).filter(u=>!u.browser));
const inventory=JSON.parse(open(__ENV.VISITOR_INVENTORY));
const wall=new Trend('visitor_wall_ms',true),errors=new Rate('visitor_unexpected_errors');
export const options={scenarios:{visitors:{executor:'per-vu-iterations',vus:users.length,iterations:1,maxDuration:'18m'}},
  batch:6,batchPerHost:6,discardResponseBodies:true,summaryTrendStats:['avg','p(50)','p(95)','p(99)','max'],
  thresholds:{visitor_unexpected_errors:['rate<0.01'],'data_received{environment:live}':[],'data_received{environment:isolated}':[]}};
const coordinator=__ENV.VISITOR_COLLECTOR||'http://127.0.0.1:8082';
const controlHeaders={Authorization:`Bearer ${__ENV.VISITOR_HARNESS_KEY}`,'Content-Type':'application/json'};
function control(method,path,payload,extra={}) {
  return http.request(method,coordinator+path,payload===undefined?null:JSON.stringify(payload),{responseType:'text',headers:{...controlHeaders,...extra},timeout:'10s',tags:{environment:'harness',name:path}});
}
function unbox(r){try{const j=r.json();return j.data??j;}catch{return null;}}
const pause=ms=>new Promise(resolve=>setTimeout(resolve,Math.max(0,ms)));
async function waitUntil(t){await pause(t-Date.now());}
export default async function(){
  const user=users[__VU-1],buffer=[];let state=null;
  const event=(type,extra={})=>buffer.push({type,session:user.session,at:Date.now(),source:'protocol',...extra});
  const flush=()=>{if(buffer.length){const r=control('POST','/events',buffer);if(r.status!==200)throw new Error('Event coordinator unavailable');buffer.splice(0);}};
  while(!state?.armed){const r=control('GET','/state');if(r.status!==200)throw new Error('Coordinator unavailable');state=unbox(r);await pause(1000);}
  const clock=state.armed;
  const cached=new Set();
  let lastStopCheck=0;
  const checkStop=()=>{if(Date.now()-lastStopCheck>2000){const r=control('GET','/state');if(r.status!==200)throw new Error('Safety coordinator unavailable');state=unbox(r);lastStopCheck=Date.now();}if(state?.stop)throw new Error('Safety stop');};
  const request=async(method,url,body,environment,phase,endpoint,headers={})=>{
    const t=Date.now();const r=await http.asyncRequest(method,url,body===undefined?null:JSON.stringify(body),{
      responseType:environment==='isolated'||endpoint==='/'||endpoint==='/register'?'text':'none',headers:{'Content-Type':'application/json',...headers},timeout:'30s',tags:{environment,phase,name:endpoint},redirects:3});
    const ms=Date.now()-t;let ok=r.status>=200&&r.status<300;
    if(environment==='live'){const mime=String(r.headers['Content-Type']||'');if(endpoint==='/'||endpoint==='/register')ok=ok&&mime.includes('text/html')&&String(r.body).includes('<');else if(/\.(js|css)(\?|$)/.test(endpoint))ok=ok&&!mime.includes('text/html');}
    wall.add(ms,{environment,phase,endpoint});errors.add(!ok,{environment,phase,endpoint});
    event('request',{at:t,environment,phase,endpoint,ms,ok,status:r.status,bytes:Number(r.headers['Content-Length']||0),error:r.error_code?String(r.error_code):undefined});
    return r;
  };
  const publicGet=(path,phase)=>{if(!path.startsWith('/')||path.startsWith('//'))throw new Error('Invalid public path');return request('GET',config.liveUrl+path,undefined,'live',phase,path);};
  const assets=async(list,phase)=>{
    const pending=list.filter(p=>!cached.has(p));
    for(let i=0;i<pending.length;i+=6){checkStop();await Promise.all(pending.slice(i,i+6).map(async p=>{const r=await publicGet(p,phase);if(r.status===200)cached.add(p);}));flush();}
  };
  const authHeaders={'x-vedora-load-session':user.session,'x-vedora-load-signature':user.signature};
  const api=(method,path,body,access)=>request(method,config.apiUrl+path,body,'isolated','signup',path,{...authHeaders,...(access?{Authorization:`Bearer ${access}`}:{})});
  try{
    await waitUntil(clock.startsAt);event('arrival');
    const home=await publicGet('/','arrival');if(home.status!==200)throw new Error('Homepage failed');
    await assets(inventory.home,'arrival');flush();
    await waitUntil(clock.startsAt+20000);await assets(inventory.scroll,'scroll');
    await waitUntil(clock.startsAt+45000);const reg=await publicGet('/register','register');if(reg.status!==200)throw new Error('Registration page failed');
    await assets(inventory.register,'register');flush();
    const background=assets(inventory.precache||[],'background-precache').catch(error=>{event('browser_error',{environment:'live',error:error.message});});
    await waitUntil(clock.signupAt);
    state=unbox(control('GET','/state'));if(state?.stop)throw new Error('Safety stop before registration');
    const started=Date.now();event('signup_start');
    const sent=await api('POST','/auth/request-signup-otp',{email:user.email});flush();
    if(sent.status<200||sent.status>=300)throw new Error('Signup code request failed');
    const captureStart=Date.now();let otp=null;
    while(Date.now()-captureStart<60000){
      const r=control('GET','/otp?session='+encodeURIComponent(user.session),undefined,{'x-vedora-load-signature':user.signature});
      if(r.status!==200)throw new Error('OTP collector failed');otp=unbox(r);if(otp?.code)break;await pause(500);
    }
    const captureWaitMs=Date.now()-captureStart;if(!otp?.code)throw new Error('OTP capture deadline exceeded');
    const verified=unbox(await api('POST','/auth/verify-signup-otp',{email:user.email,code:otp.code}));
    if(!verified?.ticket)throw new Error('OTP verification failed');
    const created=unbox(await api('POST','/auth/finish-signup',{ticket:verified.ticket,name:user.name,password:user.password}));
    if(!created?.accessToken)throw new Error('Account creation failed');
    const token=created.accessToken;
    await api('GET','/users/me',undefined,token);
    const patched=await api('PATCH','/onboarding/session',{currentStep:user.gradeLevel==='CLASS_12'?'stream':'promo',screensViewed:['profile','promo'],draft:{name:user.name,gradeLevel:user.gradeLevel,schoolName:'Synthetic Load Test School'}},token);
    if(patched.status<200||patched.status>=300)throw new Error('Onboarding session failed');
    const onboarded=await api('POST','/onboarding/complete',{role:'STUDENT',name:user.name,gradeLevel:user.gradeLevel,schoolName:'Synthetic Load Test School',...(user.gradeLevel==='CLASS_12'?{stream:'PCM'}:{})},token);
    if(onboarded.status<200||onboarded.status>=300)throw new Error('Onboarding completion failed');
    const me=unbox(await api('GET','/users/me',undefined,token));
    const ok=!!me?.id&&me.email===user.email&&me.gradeLevel===user.gradeLevel;
    event('complete',{ok,accountId:me?.id,emailMatches:me?.email===user.email,gradeMatches:me?.gradeLevel===user.gradeLevel,
      elapsedMs:Date.now()-started,processingMs:Date.now()-started-captureWaitMs,captureWaitMs});flush();
    await background;flush();
  }catch(error){event('complete',{ok:false,error:error.message});flush();}
  let action=0;
  while(Date.now()<clock.endsAt){
    await pause(7000);action++;
    state=unbox(control('GET','/state'));if(state?.stop)break;
    if(action%12===0){await publicGet(action%24?'/register':'/','observation');flush();}
  }
  flush();
}
