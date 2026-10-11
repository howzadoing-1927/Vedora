const fs=require('node:fs');const path=require('node:path');const {spawn}=require('node:child_process');
const {validateTargets,privateJson,identities}=require('./config.cjs');const {makeCollector}=require('./collector.cjs');
const {report}=require('./report.cjs');
const {summarize}=require('./stats.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function phase(config,offset){
  const dir=`/opt/visitor/results/${offset?'smoke':'main'}`;const priv=`/opt/visitor/private/${offset?'smoke':'main'}`;
  fs.mkdirSync(dir,{recursive:true,mode:0o700});fs.mkdirSync(priv,{recursive:true,mode:0o700});
  const users=identities(config,config.loadSecret).map(u=>offset?{...u,index:u.index+offset,session:config.runId+':'+(u.index+offset),email:config.runId+'.smoke.'+u.index+'@signup.vedora.test'}:u);
  if(offset){const {signature}=require('./config.cjs');for(const u of users)u.signature=signature(config.loadSecret,u.session);}
  privateJson(path.join(priv,'users.json'),users);privateJson(path.join(priv,'config.json'),config);
  const collector=makeCollector(config,users,{output:dir,mailpitUrl:'http://127.0.0.1:8025'});await collector.start();
  privateJson('/opt/visitor/private/current.json',{phase:offset?'smoke':'main',config,users});
  const env={...process.env,VISITOR_PRIVATE_DIR:priv,VISITOR_CONFIG:path.join(priv,'config.json'),VISITOR_USERS:path.join(priv,'users.json'),VISITOR_INVENTORY:'/opt/visitor/private/inventory.json',VISITOR_HARNESS_KEY:config.harnessKey};
  fs.writeFileSync(path.join(priv,'protocol.env'),'VISITOR_HARNESS_KEY='+config.harnessKey+'\n',{mode:0o600});
  const log=fs.openSync(path.join(dir,'protocol.log'),'w',0o600);
  const args=['docker','run','--rm','--name','visitor-k6','--network','host','--user',`${process.getuid()}:${process.getgid()}`,'-v','/opt/visitor:/work','-e','VISITOR_CONFIG=/work'+env.VISITOR_CONFIG.slice('/opt/visitor'.length),'-e','VISITOR_USERS=/work'+env.VISITOR_USERS.slice('/opt/visitor'.length),'-e','VISITOR_INVENTORY=/work/private/inventory.json','--env-file',path.join(priv,'protocol.env'),'grafana/k6:2.3.0','run','--summary-export','/work/results/'+(offset?'smoke':'main')+'/k6-summary.json','/work/scripts/loadtest/visitor-signup/journeys.k6.js'];
  const child=spawn('sudo',args,{env,stdio:['ignore',log,log]});let exit=null;child.on('exit',code=>{exit=code;});child.on('error',()=>{exit=255;collector.halt('k6 could not start');});
  const deadline=Date.now()+120000;
  let ready=false;while(Date.now()<deadline){try{const response=await fetch('http://127.0.0.1:8082/state',{headers:{Authorization:`Bearer ${config.harnessKey}`}});const r=await response.json();if(r.browserReady){ready=true;break;}}catch{}await sleep(500);}
  if(!ready){collector.halt('Browser cohort was not ready');child.kill('SIGTERM');await collector.close();throw new Error('Browser preparation failed');}
  const headers={Authorization:`Bearer ${config.harnessKey}`,'Content-Type':'application/json'};
  const startsAt=Date.now()+30000;
  privateJson('/opt/visitor/results/phase.json',{phase:offset?'smoke':'main',count:config.count,startsAt,signupAt:startsAt+90000});
  const armed=await fetch('http://127.0.0.1:8082/arm',{method:'POST',headers,body:JSON.stringify({startsAt})});if(!armed.ok)throw new Error('Cannot arm cohort');
  const endsAt=startsAt+15*60000;
  while(Date.now()<endsAt+60000){if(exit!==null&&Date.now()>endsAt){const r=await(await fetch('http://127.0.0.1:8082/state',{headers})).json();if(r.browserFinished)break;}await sleep(5000);}
  if(exit===null){collector.halt('Protocol generator did not finish');await new Promise(resolve=>{const p=spawn('sudo',['docker','stop','--time','10','visitor-k6'],{stdio:'ignore'});p.on('exit',resolve);});}
  const initial=await(await fetch('http://127.0.0.1:8082/summary',{headers})).json();
  const metadata={...initial.metadata,protocolExit:exit};
  try{const k6=JSON.parse(fs.readFileSync(path.join(dir,'k6-summary.json')));metadata.transferBytes={live:k6.metrics['data_received{environment:live}']?.count??null,isolated:k6.metrics['data_received{environment:isolated}']?.count??null,scope:'k6 protocol cohort only; excludes private coordinator and browser traffic'};}catch{metadata.transferBytes={scope:'Protocol byte counts unavailable'};}
  const summary=summarize(collector.events,config,metadata);report(summary,dir);await collector.close();fs.closeSync(log);
  if(offset&&summary.completedAccounts!==config.count)throw new Error('Smoke signup cohort did not complete');
  return summary;
}
async function main(){
  const root=JSON.parse(fs.readFileSync('/opt/visitor/private/config.json'));validateTargets(root);
  // The same real signup flow is first checked with disposable identities outside the main cohort.
  await phase({...root,count:10,browserCount:2},1000);
  await sleep(65000); // Clear probe throttling buckets before the measured cohort.
  const summary=await phase(root,0);privateJson('/opt/visitor/results/final.json',summary);
  fs.writeFileSync('/opt/visitor/results/finished',summary.status+'\n');
}
if(require.main===module)main().catch(()=>{fs.writeFileSync('/opt/visitor/results/runner-failed','Harness execution failed; preserve partial evidence.\n');process.exitCode=1;});
module.exports={phase};
