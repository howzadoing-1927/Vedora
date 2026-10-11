const c=require('./core.cjs');
const bcrypt=require('bcrypt');
async function main(){
 if(process.env.ALLOW_LIVE_PYQ_TEST!=='1')throw new Error('Set ALLOW_LIVE_PYQ_TEST=1 for the explicitly authorized production test');
 const resuming=c.fs.existsSync(c.path.join(c.DIR,'manifest.json'));
 if(resuming&&process.env.PYQ_RESUME!=='1')throw new Error('Run directory already has an account manifest; use PYQ_RESUME=1 to resume this exact run');
 const runId=`pyq-${new Date().toISOString().replace(/[-:.TZ]/g,'')}-${c.crypto.randomBytes(3).toString('hex')}`;
 const manifest=resuming?c.read('manifest.json'):{runId,startedAt:new Date().toISOString(),base:c.BASE,web:c.WEB,users:[],signupUsers:[],budget:{capInr:2000,newWorkLimitInr:1600,reserveInr:400,committedInr:100,shortAttemptReserveInr:10,fullAttemptReserveInr:40}};
 if(manifest.preparedAt)throw new Error('Preparation already complete');
 c.write('manifest.json',manifest);
 const before={at:new Date().toISOString()};
 for(const name of ['mathema-backend','mathema-corrector']){const app=await c.az(['containerapp','show','-g',c.RG,'-n',name]); before[name]={revision:app.properties.latestReadyRevisionName,resources:app.properties.template.containers[0].resources,scale:app.properties.template.scale,image:app.properties.template.containers[0].image,ingress:app.properties.configuration.ingress};}
 before.aiDeployments=await c.az(['cognitiveservices','account','deployment','list','-g',c.RG,'-n','mathema-aoai-mpcj','--query','[].{name:name,model:properties.model,sku:sku,limits:properties.rateLimits}']);
 before.pg=await c.az(['postgres','flexible-server','show','-g',c.RG,'-n','mathema-pg-mpcjrbbnq3n5s','--query','{sku:sku,storage:storage,state:state}']);
 before.pgMaxConnections=await c.az(['postgres','flexible-server','parameter','show','-g',c.RG,'--server-name','mathema-pg-mpcjrbbnq3n5s','--name','max_connections','--query','value']);
 c.write('baseline.json',before);
 const prisma=await c.db();
 try {
 for(let base=0;base<1005;base+=20){
  const batch=await Promise.all(Array.from({length:Math.min(20,1005-base)},async(_,i)=>{const n=base+i; const password=c.crypto.randomBytes(18).toString('base64url')+'!7a'; const user=manifest.users[n]||{id:`${manifest.runId}-${n+1}`,email:`${manifest.runId}.${n+1}@vedora.load`,password,deviceId:`${manifest.runId}-device-${n+1}`,name:`PYQ Load Student ${n+1}`,classLevel:n%2===0?'10':'12',browser:n>=1000};return {user,passwordHash:await bcrypt.hash(user.password,10)};}));
  for(let i=0;i<batch.length;i++)manifest.users[base+i]=batch[i].user;c.write('manifest.json',manifest);
  await prisma.user.createMany({skipDuplicates:true,data:batch.map(({user,passwordHash})=>({id:user.id,email:user.email,name:user.name,passwordHash,examDate:new Date('2027-03-01'),targetGrade:9,gradeLevel:`CLASS_${user.classLevel}`,schoolName:'Disposable load-test account',stream:user.classLevel==='12'?'PCM':null,role:'STUDENT',tenantId:null,emailVerifiedAt:new Date(),trialEndsAt:new Date(Date.now()+24*60*60*1000)}))});
  if(base%100===0)console.log(`Prepared ${manifest.users.length}/1005 unique student accounts`);
 }
 await prisma.onboardingSession.createMany({skipDuplicates:true,data:manifest.users.map(user=>({userId:user.id,entryPoint:'email',currentStep:'done',screensViewed:['account','role','grade','done'],draft:{name:user.name,role:'STUDENT',gradeLevel:`CLASS_${user.classLevel}`},completedAt:new Date()}))});
 const catalog={};
 for(const classLevel of ['10','12']){
  const user=manifest.users.find(u=>u.classLevel===classLevel);const auth=await c.login(user);
  const papers=await c.request(user,auth,`/students/study/pyqs?class=${classLevel}`);
  const chapters=await c.request(user,auth,`/students/study/pyqs/chapters?class=${classLevel}`);
  if(papers.status!==200||!papers.data?.length||chapters.status!==200||!chapters.data?.length)throw new Error(`Class ${classLevel} PYQ catalogue unavailable`);
  const details=[];for(const p of papers.data){const r=await c.request(user,auth,`/students/study/pyqs/${p.id}?class=${classLevel}`);if(r.status!==200||!r.data?.questions?.length)throw new Error('Invalid paper');details.push(r.data);}
  catalog[classLevel]={papers:papers.data,chapters:chapters.data,details};
  console.log(`Class ${classLevel}: ${papers.data.length} papers, ${chapters.data.length} chapters`);
 }
 c.write('catalogue.json',catalog);c.write('browse-catalogue.json',Object.fromEntries(Object.entries(catalog).map(([cls,v])=>[cls,{papers:v.papers.map(p=>({id:p.id})),chapters:v.chapters.map(ch=>({id:ch.id})),details:v.details.map(d=>({id:d.id,questionIds:d.questions.slice(0,5).map(q=>q.id)}))}])));manifest.preparedAt=new Date().toISOString();c.write('manifest.json',manifest);
 console.log('Preparation completed; no production app or scaling changes made.');
 }finally{await prisma.$disconnect();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
