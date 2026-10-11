const test=require('node:test');const assert=require('node:assert/strict');const path=require('node:path');const {execFileSync}=require('node:child_process');
test('Azure quota preflight accepts string counts and still refuses insufficient cores',()=>{
 const script=`import importlib.util\nspec=importlib.util.spec_from_file_location('visitor_cloud',${JSON.stringify(path.resolve(__dirname,'../cloud.py'))})\nm=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\nrows=[{'name':{'value':q},'currentValue':'2','limit':'65'} for q in ['cores','standardDASv5Family']]\nm.require_generator_quota(rows)\nrows[1]['limit']='13'\ntry: m.require_generator_quota(rows)\nexcept RuntimeError: print('correctly blocked')\nelse: raise Exception('quota violation accepted')`;
 assert.match(execFileSync('python3',['-c',script],{encoding:'utf8',env:{...process.env,RUNNER_TEMP:'/tmp/visitor-preflight-unit',PYTHONPYCACHEPREFIX:'/tmp/visitor-signup-python'}}),/correctly blocked/);
});
