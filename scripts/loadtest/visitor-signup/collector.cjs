const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { monitorEventLoopDelay } = require('node:perf_hooks');
const { validateTargets, privateJson, unwrap } = require('./config.cjs');
const { safetyReason, summarize } = require('./stats.cjs');
const { Client } = require('pg');
const {memoryPercent}=require('./host-metrics.cjs');
const EVENT_FIELDS = ['type','session','at','source','environment','phase','endpoint','ms','ok','status',
  'bytes','error','accountId','emailMatches','gradeMatches','elapsedMs','processingMs','captureWaitMs',
  'profile','metric','metricId','pageKind','value','cpuPercent','memoryPercent','eventLoopLagMs','longTasks','frameP95Ms','frameMaxMs'];
function sanitize(event) {
  if (!event || typeof event !== 'object' || !['request','arrival','signup_start','complete','generator','vitals','browser_error','scroll','browser_end'].includes(event.type)) throw new Error('Invalid event');
  const result={};
  for (const key of EVENT_FIELDS) if (event[key] !== undefined) result[key]=event[key];
  if (!Number.isFinite(result.at)) throw new Error('Event must include timestamp');
  if (typeof result.error === 'string') result.error=result.error.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/ig,'[redacted-email]').slice(0,240);
  return result;
}
function makeCollector(config, manifest, opts={}) {
  validateTargets(config);
  const users=new Map(manifest.map(u=>[u.session,u]));
  const events=[], codes=new Map(), seen=new Set();
  const output=opts.output;
  let browserReady=false,browserFinished=false,armed=null,stop=null,healthFailures=0,latencyTicks=0,databaseConnections=null,maxConnections=null;
  let database=null, lastCpu=os.cpus().map(c=>c.times), lastTime=Date.now();
  const lag=monitorEventLoopDelay({resolution:20});lag.enable();
  if(output) fs.mkdirSync(output,{recursive:true,mode:0o700});
  function record(event) {
    const sanitized=sanitize(event); events.push(sanitized);
    if(output) fs.appendFileSync(path.join(output,'events.ndjson'),JSON.stringify(sanitized)+'\n',{mode:0o600});
  }
  function halt(reason) {
    if(!stop){stop={at:Date.now(),reason};if(output)privateJson(path.join(output,'stop.json'),stop);}
  }
  const secret=config.harnessKey;
  const server=http.createServer(async(req,res)=>{
    const reply=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(value));};
    if(req.headers.authorization!==`Bearer ${secret}`)return reply(401,{error:'Unauthorized'});
    const url=new URL(req.url,'http://collector');
    try {
      if(req.method==='GET' && url.pathname==='/state')return reply(200,{armed,stop,browserReady,browserFinished});
      if(req.method==='GET' && url.pathname==='/manifest')return reply(200,{config:{...config,harnessKey:undefined,databaseUrl:undefined,loadSecret:undefined},users:manifest});
      if(req.method==='GET' && url.pathname==='/otp') {
        const user=users.get(url.searchParams.get('session'));
        if(!user || req.headers['x-vedora-load-signature']!==user.signature)return reply(403,{error:'Unknown test session'});
        return reply(200,codes.get(user.session)||{pending:true});
      }
      let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>1024*1024)throw new Error('Event payload too large');}
      const body=raw?JSON.parse(raw):{};
      if(req.method==='POST' && url.pathname==='/browser-ready'){if(body.sessions!==config.browserCount)throw new Error('Incomplete browser cohort');browserReady=true;return reply(200,{ok:true});}
      if(req.method==='POST' && url.pathname==='/browser-finished'){browserFinished=true;return reply(200,{ok:true});}
      if(req.method==='POST' && url.pathname==='/arm') {
        if(!browserReady)throw new Error('Browsers must be ready before release');
        if(armed)throw new Error('A collector can only be armed once');
        if(!Number.isFinite(body.startsAt)||body.startsAt<Date.now()+10000)throw new Error('Start requires at least ten seconds of lead time');
        armed={startsAt:body.startsAt,signupAt:body.startsAt+90000,endsAt:body.startsAt+15*60000};
        return reply(200,armed);
      }
      if(req.method==='POST' && url.pathname==='/events') {
        if(!Array.isArray(body)||body.length>300)throw new Error('Invalid event batch');
        for(const event of body){if(event.session&&!users.has(event.session))throw new Error('Unknown test session');record(event);}
        return reply(200,{ok:true});
      }
      if(req.method==='POST' && url.pathname==='/stop'){halt(String(body.reason||'Operator stopped test'));return reply(200,stop);}
      if(req.method==='GET' && url.pathname==='/summary') {
        const metadata={startsAt:armed?.startsAt,endsAt:armed?.endsAt,observationComplete:!!armed&&Date.now()>=armed.endsAt&&browserFinished,stop,databaseConnections,maxConnections,reconciled:false};
        if(database){
          const rows=await database.query('SELECT u.id,u.email,u."gradeLevel",u.role,o."completedAt" FROM "User" u LEFT JOIN "OnboardingSession" o ON o."userId"=u.id WHERE u.email LIKE $1',[`${config.runId}.%@signup.vedora.test`]);
          const found=new Map(rows.rows.map(r=>[r.email,r]));
          metadata.databaseAccounts=rows.rowCount;
          metadata.reconciled=manifest.every(u=>{const r=found.get(u.email);return r&&r.gradeLevel===u.gradeLevel&&r.role==='STUDENT'&&r.completedAt;});
          metadata.integrityMismatchCount=manifest.filter(u=>{const r=found.get(u.email);const e=events.find(e=>e.type==='complete'&&e.session===u.session&&e.ok);return !r||!e||r.id!==e.accountId||!r.completedAt||r.gradeLevel!==u.gradeLevel;}).length;
          metadata.reconciled=metadata.reconciled&&metadata.integrityMismatchCount===0;
        }
        const summary=summarize(events,config,metadata);
        if(output)privateJson(path.join(output,'summary.json'),summary);
        return reply(200,summary);
      }
      return reply(404,{error:'Unknown collector route'});
    } catch(error){reply(400,{error:'Collector request failed'});if(output)fs.appendFileSync(path.join(output,'collector-errors.log'),`${Date.now()} ${error.message.replace(/password|token|secret/ig,'[redacted]')}\n`);}
  });
  let pulling=false;
  async function collectMail() {
    if(pulling||!opts.mailpitUrl)return;pulling=true;
    try{
      let start=0,total=1;
      while(start<total){
        const response=await fetch(`${opts.mailpitUrl}/api/v1/messages?start=${start}&limit=200`,{signal:AbortSignal.timeout(5000)});
        if(!response.ok)throw new Error('Mailbox list failed');
        const data=await response.json();total=Number(data.total||0);
        for(const message of data.messages||[]){
          if(seen.has(message.ID))continue;
          const recipients=(message.To||[]).map(v=>v.Address);
          const user=manifest.find(u=>recipients.includes(u.email));
          if(!user){seen.add(message.ID);continue;}
          const detail=await fetch(`${opts.mailpitUrl}/api/v1/message/${encodeURIComponent(message.ID)}`,{signal:AbortSignal.timeout(5000)});
          if(!detail.ok)continue;
          const full=await detail.json();const match=String(full.Text||'').match(/verification code is (\d{6})/);
          if(match){codes.set(user.session,{code:match[1],capturedAt:Date.now()});seen.add(message.ID);}
        }
        start+=200;
      }
    }catch(error){halt('Private mailbox capture is unavailable');}finally{pulling=false;}
  }
  async function monitor() {
    const current=os.cpus().map(c=>c.times);
    let total=0,idle=0;current.forEach((c,i)=>{for(const k of Object.keys(c))total+=c[k]-lastCpu[i][k];idle+=c.idle-lastCpu[i].idle;});lastCpu=current;
    record({type:'generator',source:'protocol',at:Date.now(),cpuPercent:total?100*(1-idle/total):0,memoryPercent:memoryPercent(),eventLoopLagMs:lag.percentile(95)/1e6});lag.reset();
    if(database){try{
      const result=await database.query('SELECT count(*)::int AS active FROM pg_stat_activity');databaseConnections=result.rows[0].active;
      const reason=safetyReason(events,Date.now(),databaseConnections,maxConnections);if(reason)halt(reason);
    }catch(error){halt('Database monitoring unavailable');}}
    if(armed&&Date.now()>=armed.startsAt){
      const recent=events.filter(e=>e.type==='request'&&e.environment==='live'&&e.at>=Date.now()-60000).map(e=>e.ms).sort((a,b)=>a-b);
      latencyTicks=recent.length&&recent[Math.ceil(recent.length*.95)-1]>10000?latencyTicks+1:0;
      if(latencyTicks>=24)halt('Browsing latency above ten seconds for two minutes');
      try{const r=await fetch(`${config.apiUrl}/health/ready`,{signal:AbortSignal.timeout(5000)});healthFailures=r.ok?0:healthFailures+1;}catch{healthFailures++;}
      if(healthFailures>=3)halt('Three isolated readiness checks failed');
      const reason=safetyReason(events,Date.now(),databaseConnections,maxConnections);if(reason)halt(reason);
      const committed=config.baseCostInr+(Date.now()-config.provisionedAt)/3600000*config.hourlyCeilingInr;
      if(committed>=config.stopInr)halt('Estimated committed spending reached ₹1,600');
    }
    lastTime=Date.now();
  }
  const intervals=[];
  async function start(port=8082,host='0.0.0.0'){
    if(config.databaseUrl){database=new Client({connectionString:config.databaseUrl});await database.connect();const r=await database.query('SHOW max_connections');maxConnections=Number(r.rows[0].max_connections);}
    await new Promise(resolve=>server.listen(port,host,resolve));
    intervals.push(setInterval(collectMail,500),setInterval(()=>monitor().catch(()=>halt('Monitoring failed')),5000));
    return server.address();
  }
  async function close(){for(const timer of intervals)clearInterval(timer);lag.disable();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));if(database)await database.end();}
  return {start,close,events,record,halt};
}
if(require.main===module){
  const dir=process.env.VISITOR_PRIVATE_DIR||'/opt/visitor/private';
  const config=JSON.parse(fs.readFileSync(path.join(dir,'config.json')));
  const manifest=JSON.parse(fs.readFileSync(path.join(dir,'users.json')));
  const collector=makeCollector(config,manifest,{output:process.env.VISITOR_RESULT_DIR||'/opt/visitor/results',mailpitUrl:'http://127.0.0.1:8025'});
  collector.start().then(()=>console.log('Private test coordinator ready')).catch(error=>{console.error('Coordinator startup failed');process.exitCode=1;});
  process.on('SIGTERM',()=>collector.close().then(()=>process.exit(0)));
}
module.exports={makeCollector,sanitize};
