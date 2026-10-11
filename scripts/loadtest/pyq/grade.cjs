const c=require('./core.cjs');
async function submit(user,index,kind,record,authOverride){
 const fixtures=c.read('fixtures.json')[user.classLevel];const wrong=index%4===1;const key=kind==='full'?'full':wrong?'short-wrong':'short-correct';
 const photo=kind!=='full'&&index%2===1;const file=fixtures[key][photo?'photo':'pdf'];const filename=`${user.id}-${Date.now()}-${file}`;
 const auth=authOverride||await c.login(user);const bytes=c.fs.readFileSync(c.path.join(c.DIR,'fixtures',file));const form=new FormData();
 form.set('source',kind==='full'?'paper':'custom');if(kind==='full')form.set('paperId',fixtures.paperId);
 form.set('questionIds',JSON.stringify(kind==='full'?[]:fixtures.shortQuestionIds));form.set('classLevel',user.classLevel);form.set('mode','casual');form.set('pageNumbers','[1]');form.append('files',new Blob([bytes],{type:photo?'image/jpeg':'application/pdf'}),filename);
 const row={userId:user.id,classLevel:user.classLevel,kind,wrongFixture:wrong&&kind!=='full',format:photo?'photo':'pdf',bytes:bytes.length,filename,startedAt:new Date().toISOString(),source:'api'};
 record(row);const r=await c.request(user,auth,'/students/study/pyqs/attempts',{method:'POST',body:form,timeout:120000});row.submitStatus=r.status;row.submitMs=r.ms;row.id=r.data?.id;row.submitError=r.error;
 if(!row.id){const prisma=await c.db();try{const matches=await prisma.pyqAttempt.findMany({where:{studentId:user.id,files:{some:{fileName:filename}}},select:{id:true}});if(matches.length===1){row.id=matches[0].id;row.acknowledgementMissing=true;}}finally{await prisma.$disconnect();}}
 record(row);if(!row.id){row.finalStatus='NOT_ACCEPTED';record(row);return row;}
 return track(user,auth,row,record);
}
async function track(user,auth,row,record){
 const start=Date.parse(row.startedAt),deadline=start+15*60*1000;let lastStage=null;row.pollErrors=[];
 while(Date.now()<deadline){
  if(Date.now()-(auth.at||start)>10*60*1000)auth=await c.login(user);
  const r=await c.request(user,auth,`/students/study/pyqs/attempts/${row.id}`);
  if(r.status!==200){row.pollErrors.push({at:new Date().toISOString(),status:r.status,error:r.error});}
  else{const a=r.data;if(a.id!==row.id){row.integrityError='Attempt ID mismatch';row.finalStatus='INTEGRITY_ERROR';record(row);return row;}
   if(a.stage!==lastStage){lastStage=a.stage;(row.stages??=[]).push({stage:a.stage,status:a.gradingStatus,at:new Date().toISOString()});record(row);}
   if(a.gradingStatus==='COMPLETED'||a.gradingStatus==='FAILED'){
    row.finalStatus=a.gradingStatus;row.completionMs=Date.now()-start;row.gradingError=a.gradingError;row.reportValid=!!a.report&&Array.isArray(a.report.items)&&a.report.items.length>0&&Number.isFinite(a.report.scoreEarned)&&Number.isFinite(a.report.scorePossible);row.itemCount=a.report?.items?.length;row.scoreEarned=a.report?.scoreEarned;row.scorePossible=a.report?.scorePossible;
    if(row.kind==='short'){row.expectedItemCount=5;row.scoreSanity=a.report?.items?.length===5&&a.report.scorePossible===5&&(row.wrongFixture?a.report.scoreEarned<5:a.report.scoreEarned===5);}
    c.write(`report-${row.id}.json`,a);record(row);return row;
   }
  }
  await c.delay(4000);
 }
 row.finalStatus='TIMED_OUT';row.completionMs=Date.now()-start;record(row);return row;
}
module.exports={submit,track};
