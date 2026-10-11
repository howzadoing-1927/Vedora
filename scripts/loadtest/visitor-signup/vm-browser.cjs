const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const {run,buildInventory}=require('./browsers.cjs');const {privateJson}=require('./config.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function main(){
  const root=JSON.parse(fs.readFileSync('/opt/visitor/private/config.json'));
  await buildInventory(root,'/opt/visitor/results/inventory.json');
  const signalHeaders={Authorization:`Bearer ${root.harnessKey}`,'Content-Type':'application/json'};
  // The coordinator is started by the protocol runner for each phase.
  for(const phase of ['smoke','main']){
    let value;
    while(!value){try{const response=await fetch(root.collectorUrl+'/manifest',{headers:signalHeaders,signal:AbortSignal.timeout(2000)});if(response.ok){const candidate=await response.json();if((phase==='smoke'&&candidate.config.count===10)||(phase==='main'&&candidate.config.count===1000))value=candidate;}}catch{}if(!value)await sleep(500);}
    const config={...root,...value.config,collectorUrl:root.collectorUrl};
    const dir='/opt/visitor/results/'+phase;fs.mkdirSync(dir,{recursive:true,mode:0o700});
    // run() writes ready.json after all browser contexts and the isolated forms are prepared.
    let failure=null;const running=run(config,value.users,dir).catch(error=>{failure=error;});
    while(!fs.existsSync(path.join(dir,'ready.json'))){if(failure)throw failure;await sleep(250);}
    await fetch(root.collectorUrl+'/browser-ready',{method:'POST',headers:signalHeaders,body:JSON.stringify({sessions:value.config.browserCount})});
    await running;if(failure)throw failure;
    await fetch(root.collectorUrl+'/browser-finished',{method:'POST',headers:signalHeaders,body:'{}'});
    await sleep(1000);
  }
  fs.writeFileSync('/opt/visitor/results/finished','Browser cohort finished\n');
}
if(require.main===module)main().catch(()=>{fs.writeFileSync('/opt/visitor/results/browser-failed','Browser harness failed\n');process.exitCode=1;});
