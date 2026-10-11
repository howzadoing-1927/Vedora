const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const runFile = promisify(execFile);
const ROOT = path.resolve(__dirname, '../../..');
const SUB = '32c5d585-64e1-44ff-ba52-e2a0d6da41b9';
const RG = 'matheo-prod';
const BASE = 'https://mathema-backend.braverock-7d18cf09.centralindia.azurecontainerapps.io/api/v1';
const WEB = 'https://www.vedoraai.tech';
const DIR = process.env.PYQ_RUN_DIR;
function requireDir() { if (!DIR || !path.isAbsolute(DIR)) throw new Error('PYQ_RUN_DIR must be an absolute private artifact directory'); return DIR; }
function write(name, value) { fs.mkdirSync(requireDir(), { recursive:true, mode:0o700 }); const file = path.join(DIR,name); fs.writeFileSync(file,JSON.stringify(value,null,2),{mode:0o600}); fs.chmodSync(file,0o600); }
function read(name) { return JSON.parse(fs.readFileSync(path.join(requireDir(),name),'utf8')); }
async function az(args) { const {stdout} = await runFile('az',[...args,'--subscription',SUB,'--output','json'],{maxBuffer:12*1024*1024,timeout:60000}); return stdout.trim()?JSON.parse(stdout):null; }
async function secret(name) { const rows = await az(['containerapp','secret','list','--name','mathema-backend','--resource-group',RG,'--show-values']); const value = rows.find(r=>r.name===name)?.value; if(!value) throw new Error(`Missing secret ${name}`); return value; }
async function db() { const {PrismaClient} = require('@prisma/client');const url=new URL(await secret('database-url'));url.searchParams.set('connection_limit','1');url.searchParams.set('connect_timeout','10');url.searchParams.set('pool_timeout','10');return new PrismaClient({datasources:{db:{url:url.toString()}}}); }
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
function headers(user,auth) { return {Accept:'application/json',Origin:WEB,'X-Device-Id':user.deviceId,'User-Agent':'Vedora-PYQ-Loadtest/1.0',...(auth?{Authorization:`Bearer ${auth.accessToken}`}:{})}; }
async function request(user,auth,route,opts={}) { const start=Date.now(); let status=0, data=null, error=null; try { const res=await fetch(`${BASE}${route}`,{...opts,headers:{...headers(user,auth),...(opts.headers||{})},signal:AbortSignal.timeout(opts.timeout||20000)});status=res.status; const text=await res.text();try {data=JSON.parse(text);data=data.data??data;}catch{error='Non-JSON response';} } catch(e){error=e.name;} return {status,data,error,ms:Date.now()-start}; }
async function login(user) { const r=await request(user,null,'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,password:user.password})}); if(r.status!==201&&r.status!==200 || !r.data?.accessToken)throw new Error(`Login failed ${r.status} ${r.error||''}`); return {...r.data,at:Date.now(),latencyMs:r.ms}; }
function quantile(values,q) { if(!values.length)return null;const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.min(sorted.length-1,Math.ceil(q*sorted.length)-1)]; }
function summarize(rows) { const failed=rows.filter(r=>!r.ok);const times=rows.map(r=>r.ms);return {requests:rows.length,failures:failed.length,failureRate:rows.length?failed.length/rows.length:null,p50Ms:quantile(times,.5),p95Ms:quantile(times,.95),p99Ms:quantile(times,.99),statusCounts:rows.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),endpoints:[...new Set(rows.map(r=>r.endpoint))]}; }
module.exports={fs,path,crypto,ROOT,SUB,RG,BASE,WEB,DIR,write,read,az,secret,db,delay,headers,request,login,quantile,summarize};
