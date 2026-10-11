const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {monitorEventLoopDelay}=require('node:perf_hooks');const {chromium}=require('playwright');
const {validateTargets,unwrap,privateJson}=require('./config.cjs');
const {memoryPercent}=require('./host-metrics.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,Math.max(0,ms)));
async function control(config,method,route,body,extra={}){
  const r=await fetch(config.collectorUrl+route,{method,headers:{Authorization:`Bearer ${config.harnessKey}`,'Content-Type':'application/json',...extra},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('Browser coordinator failed');return r.json();
}
function vitalsScript(){
  const lib=fs.readFileSync(path.join(__dirname,'node_modules/web-vitals/dist/web-vitals.iife.js'),'utf8');
  return lib+`;window.__visitorLongTasks=0;window.__visitorFrames=[];new PerformanceObserver(list=>{window.__visitorLongTasks+=list.getEntries().length;}).observe({type:'longtask',buffered:true});let previous=performance.now();function frame(t){window.__visitorFrames.push(t-previous);if(window.__visitorFrames.length>10000)window.__visitorFrames.shift();previous=t;requestAnimationFrame(frame);}requestAnimationFrame(frame);for(const [name,fn] of [['LCP',webVitals.onLCP],['INP',webVitals.onINP],['CLS',webVitals.onCLS]])fn(m=>window.visitorMetric({metric:name,metricId:m.id,pageKind:location.pathname==='/'?'home':'register',value:m.value}),{reportAllChanges:true});`;
}
async function installMetrics(context,user,environment,config,events){
  await context.exposeBinding('visitorMetric',async(_,value)=>events.push({type:'vitals',session:user.session,at:Date.now(),source:'browser',environment,profile:user.index<=10?'mobile':'desktop',...value}));
  await context.addInitScript({content:vitalsScript()});
}
function trace(page,user,environment,events){
  const started=new WeakMap();
  page.on('request',r=>{started.set(r,Date.now());if(environment==='isolated'&&r.method()==='POST'&&r.url().endsWith('/auth/request-signup-otp'))events.push({type:'signup_start',session:user.session,at:Date.now(),source:'browser'});});
  page.on('response',async r=>{
    const request=r.request(),url=new URL(r.url());
    if(environment==='live'&&url.origin!=='https://www.vedoraai.tech')return;
    if(environment==='isolated'&&!url.hostname.endsWith('.azurecontainerapps.io'))return;
    try{await r.finished();const t=started.get(request)||Date.now();events.push({type:'request',session:user.session,at:t,source:'browser',environment,
      phase:environment==='live'?'browser':'signup',endpoint:url.pathname,ms:Date.now()-t,status:r.status(),ok:r.status()>=200&&r.status()<400,bytes:0});}catch{}
  });
  page.on('requestfailed',r=>{
    const url=new URL(r.url());if(environment==='live'&&url.origin!=='https://www.vedoraai.tech')return;
    events.push({type:'request',session:user.session,at:started.get(r)||Date.now(),source:'browser',environment,phase:'browser',endpoint:url.pathname,ms:Date.now()-(started.get(r)||Date.now()),status:0,ok:false,error:'Browser request failed'});
  });
  page.on('console',m=>{if(m.type()==='error')events.push({type:'browser_error',session:user.session,at:Date.now(),source:'browser',environment,error:'Browser console error'});});
  page.on('pageerror',()=>events.push({type:'browser_error',session:user.session,at:Date.now(),source:'browser',environment,error:'Uncaught page exception'}));
}
async function scroll(page){
  await page.evaluate(async()=>{
    for(let y=0;y<document.documentElement.scrollHeight;y+=500){window.scrollTo(0,y);await new Promise(r=>setTimeout(r,180));}
    window.scrollTo(0,0);
  });
}
async function buildInventory(config,output){
  const browser=await chromium.launch({headless:true});const context=await browser.newContext();const page=await context.newPage();
  let phase='home';const groups={home:new Set(),scroll:new Set(),register:new Set(),precache:new Set()};const statuses=[];
  context.on('response',r=>{const u=new URL(r.url());if(u.origin===config.liveUrl){if(u.pathname!=='/'&&u.pathname!=='/register')groups[r.request().serviceWorker()?'precache':phase].add(u.pathname+u.search);statuses.push({path:u.pathname,status:r.status()});}});
  await page.goto(config.liveUrl,{waitUntil:'networkidle'});phase='scroll';await scroll(page);await sleep(1500);
  phase='register';await page.goto(config.liveUrl+'/register',{waitUntil:'networkidle'});await page.locator('input[type="email"]').waitFor();await page.evaluate(()=>Promise.race([navigator.serviceWorker?.ready,new Promise(r=>setTimeout(r,30000))]));await sleep(1000);
  const inventory=Object.fromEntries(Object.entries(groups).map(([key,set])=>[key,[...set].sort()]));
  if(statuses.some(s=>s.status>=400)||inventory.home.length<2||inventory.register.length<1)throw new Error('Public asset inventory or baseline is invalid');
  privateJson(output,inventory);await browser.close();return inventory;
}
async function completeSignup(signup,user,config,getCode){
  const started=Date.now();
        await signup.getByRole('button',{name:'Continue',exact:true}).click();
        await signup.getByPlaceholder('123456').waitFor({timeout:30000});
  const captureStart=Date.now();const otp=await getCode();if(!otp?.code)throw new Error('OTP capture deadline');const captureWaitMs=Date.now()-captureStart;
        await signup.getByPlaceholder('123456').fill(otp.code);await signup.getByRole('button',{name:'Verify code',exact:true}).click();
        await signup.getByPlaceholder('Your full name').fill(user.name);await signup.getByPlaceholder('At least 8 characters').fill(user.password);await signup.getByPlaceholder('Re-enter password').fill(user.password);
        await signup.getByRole('button',{name:user.gradeLevel==='CLASS_10'?'Class 10':'Class 12',exact:true}).click();await signup.getByPlaceholder('Your school').fill('Synthetic Load Test School');
        await signup.getByRole('button',{name:'Continue',exact:true}).click();
        if(user.gradeLevel==='CLASS_12'){await signup.getByRole('heading',{name:'Pick your stream'}).waitFor();await signup.getByRole('button',{name:/PCM/}).click();await signup.getByRole('button',{name:'Continue',exact:true}).click();}
        await signup.getByRole('heading',{name:'Have a promo code?'}).waitFor();await signup.getByRole('button',{name:/Skip/}).click();
        await signup.waitForURL(/\/app\//,{timeout:60000});
        const me=await signup.evaluate(async api=>{const access=localStorage.getItem('mathema.access');const response=await fetch(api+'/users/me',{headers:{Authorization:`Bearer ${access}`}});const body=await response.json();return body.data??body;},config.apiUrl);

  return {started,captureWaitMs,me,elapsedMs:Date.now()-started};
}
async function run(config,users,resultDir){
  validateTargets(config);const events=[];fs.mkdirSync(resultDir,{recursive:true,mode:0o700});
  const browser=await chromium.launch({headless:true});const selected=users.filter(u=>u.browser);
  let last=os.cpus().map(c=>c.times);const lag=monitorEventLoopDelay({resolution:20});lag.enable();
  const timer=setInterval(()=>{
    const cur=os.cpus().map(c=>c.times);let total=0,idle=0;cur.forEach((c,i)=>{for(const k of Object.keys(c))total+=c[k]-last[i][k];idle+=c.idle-last[i].idle;});last=cur;
    events.push({type:'generator',source:'browser',at:Date.now(),cpuPercent:total?100*(1-idle/total):0,memoryPercent:memoryPercent(),eventLoopLagMs:lag.percentile(95)/1e6});lag.reset();
  },5000);
  let flushing=false;const flush=async()=>{if(flushing||!events.length)return;flushing=true;try{while(events.length){const batch=events.slice(0,200);await control(config,'POST','/events',batch);events.splice(0,batch.length);}}finally{flushing=false;}};
  const flushTimer=setInterval(()=>flush().catch(()=>{}),1000);
  const contexts=await Promise.all(selected.map(async user=>{
    const mobile=user.index<=10;
    const opts={viewport:mobile?{width:390,height:844}:{width:1365,height:900},isMobile:mobile,hasTouch:mobile};
    const live=await browser.newContext(opts),test=await browser.newContext(opts);
    await installMetrics(live,user,'live',config,events);await installMetrics(test,user,'isolated',config,events);
    const page=await live.newPage(),signup=await test.newPage();trace(page,user,'live',events);trace(signup,user,'isolated',events);
    const cdp=await live.newCDPSession(page);
    if(mobile){await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:80,downloadThroughput:1600000/8,uploadThroughput:750000/8});}
    await test.route(config.apiUrl+'/**',async route=>{
      const request=route.request();
      if(['/auth/request-signup-otp','/auth/verify-signup-otp','/auth/finish-signup'].some(p=>request.url()===config.apiUrl+p))
        await route.continue({headers:{...request.headers(),'x-vedora-load-session':user.session,'x-vedora-load-signature':user.signature}});
      else await route.continue();
    });
    // Preparing the isolated form does not send a code. Only its later explicit click does.
    await signup.goto(config.testWebUrl+'/register',{waitUntil:'domcontentloaded'});await signup.locator('input[type="email"]').fill(user.email);
    return {user,live,test,page,signup};
  }));
  privateJson(path.join(resultDir,'ready.json'),{ready:true,sessions:contexts.length,at:Date.now()});
  let state;while(!(state=await control(config,'GET','/state')).armed)await sleep(250);const clock=state.armed;
  try{
    await Promise.all(contexts.map(async({user,page,signup})=>{
      try{
        await sleep(clock.startsAt-Date.now());events.push({type:'arrival',session:user.session,at:Date.now(),source:'browser'});
        await page.goto(config.liveUrl,{waitUntil:'domcontentloaded',timeout:30000});await page.locator('main').waitFor();
        await sleep(clock.startsAt+15000-Date.now());await scroll(page);
        const menu=page.getByRole('button',{name:'Open navigation'});if(await menu.isVisible()){await menu.click();await menu.click();}
        const faq=page.locator('#questions summary').first();if(await faq.count())await faq.click();
        const broken=await page.locator('img').evaluateAll(nodes=>nodes.filter(n=>n.currentSrc&&n.complete&&n.naturalWidth===0).length);if(broken)throw new Error('Broken image on live page');
        await page.screenshot({path:path.join(resultDir,`${user.index}-live-home.png`),fullPage:true});
        const frames=await page.evaluate(()=>{const v=window.__visitorFrames.sort((a,b)=>a-b);return {longTasks:window.__visitorLongTasks,frameP95Ms:v[Math.ceil(v.length*.95)-1]||0,frameMaxMs:v.at(-1)||0};});
        events.push({type:'scroll',session:user.session,at:Date.now(),source:'browser',environment:'live',...frames});
        await sleep(clock.startsAt+45000-Date.now());
        await page.locator('a[href="/register"]').first().click();await page.locator('input[type="email"]').waitFor({timeout:30000});
        await page.locator('input[type="email"]').click();
        // Do not enter or submit any email on the production form.
        await page.screenshot({path:path.join(resultDir,`${user.index}-live-register.png`)});
        await sleep(clock.signupAt-Date.now());
        if((await control(config,'GET','/state')).stop)throw new Error('Safety stop');
        const {started,captureWaitMs,me,elapsedMs}=await completeSignup(signup,user,config,async()=>{const deadline=Date.now()+60000;while(Date.now()<deadline){const otp=await control(config,'GET','/otp?session='+encodeURIComponent(user.session),undefined,{'x-vedora-load-signature':user.signature});if(otp.code)return otp;await sleep(500);}throw new Error('OTP capture deadline');});
        const ok=!!me.id&&me.email===user.email&&me.gradeLevel===user.gradeLevel;
        events.push({type:'complete',session:user.session,at:Date.now(),source:'browser',ok,accountId:me.id,emailMatches:me.email===user.email,gradeMatches:me.gradeLevel===user.gradeLevel,elapsedMs:Date.now()-started,processingMs:Date.now()-started-captureWaitMs,captureWaitMs});
        await signup.screenshot({path:path.join(resultDir,`${user.index}-isolated-complete.png`)});
      }catch(error){events.push({type:'complete',session:user.session,at:Date.now(),source:'browser',ok:false,error:'Browser journey failed: '+error.message.split('\n')[0]});}
      while(Date.now()<clock.endsAt){await sleep(7000);if((await control(config,'GET','/state')).stop)break;await scroll(page).catch(()=>{});}
      // Visibility change finalizes LCP/INP for every navigation.
      await page.goto('about:blank');events.push({type:'browser_end',session:user.session,at:Date.now(),source:'browser'});
    }));
  }finally{clearInterval(timer);clearInterval(flushTimer);lag.disable();await sleep(500);await flush();await browser.close();}
}
if(require.main===module){
  const dir=process.env.VISITOR_PRIVATE_DIR||'/opt/visitor/private';const config=JSON.parse(fs.readFileSync(path.join(dir,'config.json'))),users=JSON.parse(fs.readFileSync(path.join(dir,'users.json')));
  (process.argv[2]==='inventory'?buildInventory(config,process.argv[3]):run(config,users,process.env.VISITOR_RESULT_DIR||'/opt/visitor/results')).catch(()=>{console.error('Browser harness failed; see private sanitized diagnostics');process.exitCode=1;});
}
module.exports={buildInventory,run,vitalsScript,completeSignup};
