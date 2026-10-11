const test=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const http=require('node:http');const {spawn,execFileSync}=require('node:child_process');
test('real k6 consumes coordinator JSON and completes a private fixture journey',{skip:process.env.VISITOR_K6_FIXTURE!=='1',timeout:45000},async()=>{
 const host=process.env.VISITOR_K6_HOST||'127.0.0.1';assert.ok(['127.0.0.1','host.docker.internal'].includes(host));
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'visitor-k6-fixture-'));const events=[];const calls=[];let onboarded=false;
 const user={session:'fixture-session',signature:'fixture-signature',browser:false,name:'Fixture student',email:'fixture@signup.vedora.test',password:'Fixture-only-password!93',gradeLevel:'CLASS_10'};
 const clock={startsAt:Date.now()-90000,signupAt:Date.now(),endsAt:Date.now()+3000};
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');let raw='';for await(const chunk of req)raw+=chunk;const body=raw?JSON.parse(raw):undefined;calls.push(req.method+' '+url.pathname);
  const json=value=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  if(url.pathname==='/state')return json({armed:clock,stop:false});
  if(url.pathname==='/events'){events.push(...body);return json({ok:true});}
  if(url.pathname==='/otp')return json({code:'123456'});
  if(url.pathname.startsWith('/api/v1/')){
   const endpoint=url.pathname.slice(7);let result={ok:true};
   if(endpoint==='/auth/request-signup-otp')assert.equal(body.email,user.email);
   else if(endpoint==='/auth/verify-signup-otp'){assert.equal(body.code,'123456');result={ticket:'fixture-ticket'};}
   else if(endpoint==='/auth/finish-signup'){assert.equal(body.password,user.password);result={accessToken:'fixture-token'};}
   else if(endpoint==='/onboarding/complete'){assert.equal(body.gradeLevel,user.gradeLevel);onboarded=true;}
   else if(endpoint==='/users/me')result={id:'fixture-id',email:user.email,gradeLevel:onboarded?user.gradeLevel:null};
   return json({data:result});
  }
  res.writeHead(200,{'Content-Type':'text/html'});res.end('<html><body>Private fixture</body></html>');
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const url=`http://${host}:${server.address().port}`;const container='visitor-k6-fixture-'+process.pid+'-'+Date.now();
 const write=(name,value)=>fs.writeFileSync(path.join(root,name),JSON.stringify(value),{mode:0o600});
 write('config.json',{liveUrl:url,apiUrl:url+'/api/v1'});write('users.json',[user]);write('inventory.json',{home:[],scroll:[],register:[],precache:[]});
 try{
  const args=['run','--rm','--name',container,'--user','0','--read-only',...(host==='127.0.0.1'?['--network','host']:[]),'-v',root+':/fixture:ro','-v',path.resolve(__dirname,'..')+':/harness:ro','-e','VISITOR_CONFIG=/fixture/config.json','-e','VISITOR_USERS=/fixture/users.json','-e','VISITOR_INVENTORY=/fixture/inventory.json','-e','VISITOR_COLLECTOR='+url,'-e','VISITOR_HARNESS_KEY=fixture-key','grafana/k6:2.3.0','run','--quiet','/harness/journeys.k6.js'];
  const child=spawn('docker',args,{stdio:['ignore','pipe','pipe']});let output='';child.stdout.on('data',v=>output+=v);child.stderr.on('data',v=>output+=v);
  const exit=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{child.kill('SIGTERM');reject(new Error('Private k6 fixture timed out'));},30000);child.once('error',error=>{clearTimeout(timer);reject(error);});child.once('exit',code=>{clearTimeout(timer);resolve(code);});});
  assert.equal(exit,0,output.slice(-3000));assert.ok(onboarded);assert.equal(events.filter(v=>v.type==='arrival').length,1);
  const completed=events.find(v=>v.type==='complete');assert.ok(completed?.ok);assert.equal(completed.accountId,'fixture-id');assert.ok(completed.emailMatches&&completed.gradeMatches);
  for(const endpoint of ['/auth/request-signup-otp','/auth/verify-signup-otp','/auth/finish-signup','/onboarding/session','/onboarding/complete','/users/me'])assert.ok(calls.some(v=>v.endsWith('/api/v1'+endpoint)),endpoint);
 }finally{try{execFileSync('docker',['rm','--force',container],{stdio:'ignore'});}catch{}await new Promise(resolve=>server.close(resolve));fs.rmSync(root,{recursive:true,force:true});}
});
