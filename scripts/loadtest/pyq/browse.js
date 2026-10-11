import http from 'k6/http';
import { sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Trend, Rate } from 'k6/metrics';
const users=new SharedArray('unique students',()=>JSON.parse(open(`${__ENV.PYQ_RUN_DIR}/manifest.json`)).users.filter(u=>!u.browser));
const catalog=JSON.parse(open(`${__ENV.PYQ_RUN_DIR}/browse-catalogue.json`));
const BASE=__ENV.PYQ_BASE_URL||'https://mathema-backend.braverock-7d18cf09.centralindia.azurecontainerapps.io/api/v1';
const CONTROL=__ENV.PYQ_CONTROL_URL||'http://127.0.0.1:8765';
const browseLatency=new Trend('pyq_browse_latency',true);
const browseFailures=new Rate('pyq_browse_failures');
const loginFailures=new Rate('pyq_login_failures');
const stages=__ENV.PYQ_STAGES?JSON.parse(__ENV.PYQ_STAGES):[...([10,50,100,250,500].flatMap(target=>[{duration:'30s',target},{duration:'2m',target}])),{duration:'1m',target:1000},{duration:'65m',target:1000},{duration:'2m',target:0}];
export const options={scenarios:{students:{executor:'ramping-vus',startVUs:0,stages,gracefulRampDown:'15s',gracefulStop:'15s'}},thresholds:{pyq_browse_failures:['rate<0.01'],pyq_login_failures:['rate<0.01'],pyq_browse_latency:['p(95)<2000','p(99)<5000']},summaryTrendStats:['avg','p(50)','p(95)','p(99)','max'],systemTags:['status','method','name','scenario'],discardResponseBodies:false};
let auth=null,expiresAt=0,iteration=0;
function control(){const r=http.get(`${CONTROL}/gate`,{tags:{name:'local_control'},timeout:'3s'});if(r.status!==200)throw new Error('Local safety controller unavailable');return r.json();}
function elapsed(r){return r.timings.duration+r.timings.blocked;}
function record(kind,endpoint,r,ok,extra={}){http.post(`${CONTROL}/sample`,JSON.stringify({kind,endpoint,vu:__VU,classLevel:users[__VU-1].classLevel,status:r.status,ok,ms:elapsed(r),requestMs:r.timings.duration,blockedMs:r.timings.blocked,connectingMs:r.timings.connecting,tlsMs:r.timings.tls_handshaking,error:r.error||null,errorCode:r.error_code||null,waitingMs:r.timings.waiting,receivingMs:r.timings.receiving,bytes:r.body?r.body.length:0,...extra}),{headers:{'Content-Type':'application/json'},tags:{name:'local_metrics'},timeout:'3s',responseType:'none'});}
function parsed(r){try{const b=r.json();return b.data??b;}catch{return null;}}
function login(u){const r=http.post(`${BASE}/auth/login`,JSON.stringify({email:u.email,password:u.password}),{headers:{'Content-Type':'application/json','X-Device-Id':u.deviceId,Origin:'https://www.vedoraai.tech'},tags:{name:'password_login'},timeout:'20s'});const b=parsed(r);let ok=(r.status===200||r.status===201)&&!!b?.accessToken;if(ok){const profile=http.get(`${BASE}/users/me`,{headers:{Authorization:`Bearer ${b.accessToken}`,'X-Device-Id':u.deviceId},tags:{name:'own_profile'},timeout:'20s'});ok=profile.status===200&&parsed(profile)?.id===u.id;record('login','own_profile',profile,ok);}loginFailures.add(!ok);record('login','password_login',r,ok);if(!ok)return false;auth=b;expiresAt=Date.now()+11*60*1000;return true;}
export default function(){
 const gate=control();if(gate.stop||__VU>gate.ceiling){sleep(3);return;}
 const u=users[__VU-1];if(!u)throw new Error('Missing unique student account');
 if(!auth||Date.now()>=expiresAt){if(!login(u)){sleep(8);return;}}
 const info=catalog[u.classLevel],paper=info.papers[(__VU+Math.floor(iteration/5))%info.papers.length],chapter=info.chapters[__VU%info.chapters.length];
 const detail=info.details.find(d=>d.id===paper.id)||info.details[0];
 const h={Authorization:`Bearer ${auth.accessToken}`,'X-Device-Id':u.deviceId,Origin:'https://www.vedoraai.tech',Accept:'application/json'};
 const action=iteration++%5;let route,endpoint,r;
 if(action===0){route=`/students/study/pyqs?class=${u.classLevel}`;endpoint='paper_list';}
 if(action===1){route=`/students/study/pyqs/chapters?class=${u.classLevel}`;endpoint='chapter_list';}
 if(action===2){route=`/students/study/pyqs/${paper.id}?class=${u.classLevel}`;endpoint='paper_detail';}
 if(action===3){route=`/students/study/pyqs/chapters/${chapter.id}/questions?class=${u.classLevel}`;endpoint='chapter_questions';}
 if(action===4){route='/students/study/pyqs/questions';endpoint='custom_selection';}
 const params={headers:h,tags:{name:endpoint},timeout:'20s'};
 if(action===4){r=http.post(BASE+route,JSON.stringify({class:u.classLevel,ids:detail.questionIds}),{...params,headers:{...h,'Content-Type':'application/json'}});}else r=http.get(BASE+route,params);
 const data=parsed(r);const ok=(r.status===200||(action===4&&r.status===201))&&(action===2?data?.id===paper.id&&data.questions?.length>0:Array.isArray(data)&&data.length>0);
 browseLatency.add(elapsed(r));browseFailures.add(!ok);record('browse',endpoint,r,ok);
 sleep(5+Math.random()*5);
}
export function handleSummary(data){return {[`${__ENV.PYQ_RUN_DIR}/k6-summary.json`]:JSON.stringify(data,null,2)};}
