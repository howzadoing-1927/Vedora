const c=require('./core.cjs');
async function main(){const m=c.read('manifest.json');const action=process.argv[2];
 if(action==='request'){
  if(m.signupUsers.length)throw new Error('Signup sample already requested');
  for(let i=0;i<3;i++){
   const user={email:`prakhar6218+${m.runId}-${i+1}@gmail.com`,password:c.crypto.randomBytes(18).toString('base64url')+'!7a',deviceId:`${m.runId}-signup-${i+1}`,name:`PYQ Signup Test ${i+1}`,classLevel:i%2?'12':'10',requestedAt:new Date().toISOString()};
   m.signupUsers.push(user);c.write('manifest.json',m);
   const r=await c.request(user,null,'/auth/request-signup-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email}),timeout:60000});
   user.requestStatus=r.status;user.requestLatencyMs=r.ms;c.write('manifest.json',m);console.log(JSON.stringify({sample:i+1,email:user.email,status:r.status,ms:r.ms}));
   if(r.status!==201&&r.status!==200)throw new Error('Signup OTP request failed; no additional sample emails will be sent');
  }
 }else if(action==='verify'){
  const codes=JSON.parse(c.fs.readFileSync(process.env.PYQ_CODES_FILE,'utf8'));
  for(let i=0;i<3;i++){
   const user=m.signupUsers[i];if(user.id)continue;
   const verified=await c.request(user,null,'/auth/verify-signup-otp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:user.email,code:codes[i]})});
   if(!verified.data?.ticket)throw new Error(`Verification failed for sample ${i+1}, status ${verified.status}`);
   const finished=await c.request(user,null,'/auth/finish-signup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:verified.data.ticket,name:user.name,password:user.password})});
   if(!finished.data?.accessToken)throw new Error(`Finish signup failed for sample ${i+1}`);
   const auth=finished.data;const profile=await c.request(user,auth,'/users/me');user.id=profile.data?.id;
   c.write('manifest.json',m);
   const onboard=await c.request(user,auth,'/onboarding/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:user.name,role:'STUDENT',gradeLevel:`CLASS_${user.classLevel}`,schoolName:'Disposable load-test account',...(user.classLevel==='12'?{stream:'PCM'}:{})})});
   const pyqs=await c.request(user,auth,`/students/study/pyqs?class=${user.classLevel}`);
   user.result={verifiedStatus:verified.status,finishStatus:finished.status,onboardingStatus:onboard.status,pyqStatus:pyqs.status,papers:pyqs.data?.length,elapsedSinceRequestMs:Date.now()-Date.parse(user.requestedAt)};
   c.write('manifest.json',m);console.log(JSON.stringify({sample:i+1,...user.result}));
   await c.request(user,auth,'/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refreshToken:auth.refreshToken})});
  }
 }else throw new Error('Use request or verify');
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
