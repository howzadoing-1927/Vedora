const test=require('node:test');const assert=require('node:assert/strict');const {makeCollector}=require('../collector.cjs');const {identities}=require('../config.cjs');
const config={runId:'vlt-261011060000-aabbcc',liveUrl:'https://www.vedoraai.tech',apiUrl:'https://vlt-261011060000-aabbcc-api.example.azurecontainerapps.io/api/v1',testWebUrl:'https://vlt-261011060000-aabbcc-web.example.azurecontainerapps.io',count:2,browserCount:1,budgetInr:2000,stopInr:1600,harnessKey:'private-harness-key'};
test('coordinator rejects unauthenticated access and unknown sessions without exposing credentials',async()=>{
 const c=makeCollector(config,identities(config,'secret'));const address=await c.start(0,'127.0.0.1');const base='http://127.0.0.1:'+address.port;
 try{assert.equal((await fetch(base+'/manifest')).status,401);const headers={Authorization:'Bearer '+config.harnessKey,'Content-Type':'application/json'};
 const r=await fetch(base+'/events',{method:'POST',headers,body:JSON.stringify([{type:'complete',at:1,session:'other',ok:true}])});assert.equal(r.status,400);assert.equal(c.events.length,0);
 const invalid=await fetch(base+'/arm',{method:'POST',headers,body:JSON.stringify({startsAt:Date.now()+30000})});assert.equal(invalid.status,400);
 await fetch(base+'/browser-ready',{method:'POST',headers,body:JSON.stringify({sessions:1})});const armed=await fetch(base+'/arm',{method:'POST',headers,body:JSON.stringify({startsAt:Date.now()+30000})});assert.equal(armed.status,200);
 const data=await(await fetch(base+'/manifest',{headers})).json();assert.equal(data.config.harnessKey,undefined);
 }finally{await c.close();}
});
