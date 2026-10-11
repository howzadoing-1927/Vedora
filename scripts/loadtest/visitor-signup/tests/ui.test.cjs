const test=require('node:test');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {completeSignup,vitalsScript}=require('../browsers.cjs');
const fixture=process.env.VISITOR_UI_FIXTURE_URL;
test('published-source signup selectors complete both individual student classes', {skip:!fixture,timeout:90000}, async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.VISITOR_CHROME_PATH?{executablePath:process.env.VISITOR_CHROME_PATH}:{})});
  try{
    for(const gradeLevel of ['CLASS_10','CLASS_12']){
      const context=await browser.newContext({serviceWorkers:'block'});
      await context.exposeBinding('visitorMetric',async(_,metric)=>assert.ok(['LCP','INP','CLS'].includes(metric.metric)));
      await context.addInitScript({content:vitalsScript()});
      const user={name:'Local fixture student',email:`${gradeLevel.toLowerCase()}@signup.vedora.test`,password:'LocalFixture!aA9876',gradeLevel};
      const apiUrl='https://vlt-261011060000-aabbcc-api.example.azurecontainerapps.io/api/v1';
      let completed=false;const calls=[];
      const me={id:gradeLevel,email:user.email,name:user.name,role:'STUDENT',gradeLevel:null};
      const token=Buffer.from(JSON.stringify({alg:'none'})).toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:me.id,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url')+'.fixture';
      await context.route('**/*',async route=>{
        const request=route.request();const url=new URL(request.url());
        if(url.origin===new URL(fixture).origin)return route.continue();
        if(!request.url().startsWith(apiUrl))return route.abort();
        const endpoint=url.pathname.replace('/api/v1','');calls.push(request.method()+' '+endpoint);
        let result={};
        if(endpoint==='/auth/google/config')result={enabled:false};
        else if(endpoint==='/auth/request-signup-otp'){assert.equal(request.postDataJSON().email,user.email);result={ok:true};}
        else if(endpoint==='/auth/verify-signup-otp'){assert.equal(request.postDataJSON().code,'123456');result={ok:true,ticket:'private-fixture-ticket'};}
        else if(endpoint==='/auth/finish-signup'){assert.equal(request.postDataJSON().password,user.password);result={accessToken:token,refreshToken:token};}
        else if(endpoint==='/users/me')result=me;
        else if(endpoint==='/onboarding/session')result={currentStep:completed?'done':'promo',completedAt:completed?new Date().toISOString():null,draft:{}};
        else if(endpoint==='/onboarding/complete'){const body=request.postDataJSON();assert.equal(body.gradeLevel,gradeLevel);assert.equal(body.role,'STUDENT');if(gradeLevel==='CLASS_12')assert.equal(body.stream,'PCM');me.gradeLevel=gradeLevel;completed=true;}
        else result=[];
        await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({data:result})});
      });
      const page=await context.newPage();
      await page.goto(fixture);await page.locator('main').waitFor();await page.locator('#questions summary').first().click();
      await page.locator('a[href="/register"]').first().click();await page.locator('input[type="email"]').fill(user.email);
      const result=await completeSignup(page,user,{apiUrl},async()=>({code:'123456'}));
      assert.equal(result.me.email,user.email);assert.equal(result.me.gradeLevel,gradeLevel);assert.ok(completed);
      for(const step of ['POST /auth/request-signup-otp','POST /auth/verify-signup-otp','POST /auth/finish-signup','PATCH /onboarding/session','POST /onboarding/complete'])assert.ok(calls.includes(step),step);
      await context.close();
    }
  }finally{await browser.close();}
});
