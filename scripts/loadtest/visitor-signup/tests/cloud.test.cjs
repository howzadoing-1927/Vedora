const test=require('node:test');const assert=require('node:assert/strict');const path=require('node:path');const {execFileSync}=require('node:child_process');
test('Azure quota preflight accepts string counts and still refuses insufficient cores',()=>{
 const script=`import importlib.util\nspec=importlib.util.spec_from_file_location('visitor_cloud',${JSON.stringify(path.resolve(__dirname,'../cloud.py'))})\nm=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\nrows=[{'name':{'value':q},'currentValue':'2','limit':'65'} for q in ['cores','standardDASv5Family']]\nm.require_generator_quota(rows)\nrows[1]['limit']='13'\ntry: m.require_generator_quota(rows)\nexcept RuntimeError: print('correctly blocked')\nelse: raise Exception('quota violation accepted')`;
 assert.match(execFileSync('python3',['-c',script],{encoding:'utf8',env:{...process.env,RUNNER_TEMP:'/tmp/visitor-preflight-unit',PYTHONPYCACHEPREFIX:'/tmp/visitor-signup-python'}}),/correctly blocked/);
});
test('diagnostics expose only the Azure error code and public principal identifier',()=>{
 const script=`import importlib.util\nspec=importlib.util.spec_from_file_location('visitor_cloud',${JSON.stringify(path.resolve(__dirname,'../cloud.py'))})\nm=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)\ntry: m.run(['python3','-c',\"import sys;sys.stderr.write(\\\"ERROR: (AuthorizationFailed) object id '11111111-1111-1111-1111-111111111111' private-password-value\\\");sys.exit(1)\"])\nexcept RuntimeError as e: print(str(e))`;
 const output=execFileSync('python3',['-c',script],{encoding:'utf8',env:{...process.env,RUNNER_TEMP:'/tmp/visitor-preflight-unit',PYTHONPYCACHEPREFIX:'/tmp/visitor-signup-python'}});
 assert.match(output,/AuthorizationFailed/);assert.match(output,/11111111-1111-1111-1111-111111111111/);assert.ok(!output.includes('private-password-value'));
});
