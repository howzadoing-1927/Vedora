#!/usr/bin/env python3
"""Manual CI-only orchestration. It never updates a production resource."""
import argparse, datetime, hashlib, ipaddress, json, os, pathlib, secrets, shlex, subprocess, time, urllib.request, urllib.parse, urllib.error, re, sys, base64
SUBSCRIPTION='32c5d585-64e1-44ff-ba52-e2a0d6da41b9'
PRODUCTION_GROUP='matheo-prod'
REGISTRY='mathemaacrmpcjrbbnq3n5s'
BASE_IMAGE=REGISTRY+'.azurecr.io/mathema-backend:59bbd8a'
BASE_REF='59bbd8a9c0c4c9ccced2ad19098ee22c13b0cc7d'
HERE=pathlib.Path(__file__).resolve().parent
WORK=pathlib.Path(os.environ.get('RUNNER_TEMP','/tmp'))/'visitor-signup'
WORK.mkdir(mode=0o700,parents=True,exist_ok=True)
EVIDENCE=WORK/'evidence'; EVIDENCE.mkdir(mode=0o700,exist_ok=True)
def run(args, *, text=True, check=True, input=None, timeout=900):
    result=subprocess.run([str(x) for x in args],capture_output=True,text=text,input=input,timeout=timeout)
    if check and result.returncode:
        code=re.search(r'ERROR:\s*\(([A-Za-z0-9_]+)\)',result.stderr or '')
        principal=re.search(r"object id '([0-9a-f-]{36})'",result.stderr or '',re.I)
        operation=' '.join(str(x) for x in args[:3]) if args[0]=='az' else str(args[0])
        detail=(' / '+code.group(1)) if code else ''
        if principal: detail+=' / principal '+principal.group(1)
        raise RuntimeError(f'{operation} failed with exit {result.returncode}{detail}; private output was not printed')
    return result.stdout if check else result

def az(*args, **kwargs):
    return run(['az',*args,'--subscription',SUBSCRIPTION],**kwargs)

def data(*args, **kwargs): return json.loads(az(*args,'--output','json', **kwargs))
def save(file,value):
    file=pathlib.Path(file);file.write_text(json.dumps(value,indent=2));file.chmod(0o600)
def utc(): return datetime.datetime.now(datetime.timezone.utc).isoformat()
def require_generator_quota(usages):
    for quota in ['cores','standardDASv5Family']:
        item=next(v for v in usages if v['name']['value']==quota)
        if int(item['currentValue'])+12>int(item['limit']): raise RuntimeError('Generator compute quota insufficient')
def valid_run(value):
    import re
    if not re.fullmatch(r'vlt-[0-9]{12}-[a-f0-9]{6}',value): raise RuntimeError('Invalid test run id')
    return value

def group_name(value): return 'matheo-loadtest-'+valid_run(value)
def require_owned_group(details,run_id):
    tags=details.get('tags',{})
    if details.get('name')!=group_name(run_id) or tags.get('purpose')!='visitor-signup-load-test' or tags.get('runId')!=run_id:
        raise RuntimeError('Refusing a resource group without matching test ownership')
def deployment(group,file,parameters):
    if not group.startswith('matheo-loadtest-vlt-') or group==PRODUCTION_GROUP: raise RuntimeError('Refusing non-test deployment')
    secure=WORK/(file.stem+'.parameters.json')
    save(secure,{'$schema':'https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#','contentVersion':'1.0.0.0','parameters':{k:{'value':v} for k,v in parameters.items()}})
    try:
        preview=data('deployment','group','what-if','--resource-group',group,'--template-file',file,'--parameters','@'+str(secure),'--result-format','ResourceIdOnly', '--no-pretty-print')
        save(EVIDENCE/(file.stem+'-what-if.json'),preview)
        result=data('deployment','group','create','--resource-group',group,'--name',file.stem,'--template-file',file,'--parameters','@'+str(secure),timeout=2400)
        outputs={k:v['value'] for k,v in result['properties']['outputs'].items()}
        save(EVIDENCE/(file.stem+'-outputs.json'),outputs)
        return outputs
    finally: secure.unlink(missing_ok=True)

class VM:
    def __init__(self,host,key): self.host=host; self.key=key
    def ssh(self,command,check=True,timeout=900):
        return run(['ssh','-i',self.key,'-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+str(WORK/'known_hosts'),'-o','ConnectTimeout=10','visitor@'+self.host,command],check=check,timeout=timeout)
    def put(self,source,destination):
        return run(['scp','-q','-i',self.key,'-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+str(WORK/'known_hosts'),source,'visitor@'+self.host+':'+destination])
    def get(self,source,destination):
        return run(['scp','-q','-r','-i',self.key,'-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+str(WORK/'known_hosts'),'visitor@'+self.host+':'+source,destination])

def cleanup(run_id):
    group=group_name(run_id)
    result=az('group','show','--name',group,'--output','json',check=False)
    if result.returncode:
        if 'ResourceGroupNotFound' in result.stderr: return
        raise RuntimeError('Could not verify cleanup ownership; inspect Azure access before retrying')
    details=json.loads(result.stdout)
    if details.get('tags',{}).get('purpose')!='visitor-signup-load-test' or details.get('tags',{}).get('runId')!=run_id: raise RuntimeError('Cleanup refused: ownership tags do not match')
    az('group','delete','--name',group,'--yes','--no-wait')
    state={'runId':run_id,'resourceGroup':group,'requestedAt':utc(),'status':'deletion requested'}
    save(EVIDENCE/'cleanup.json',state)
    image_failures=[]
    for suffix in ['backend','frontend']:
        deleted=az('acr','repository','delete','--name',REGISTRY,'--image',f'visitor-signup-test/{run_id}-{suffix}:test','--yes',check=False)
        if deleted.returncode and not any(v in deleted.stderr for v in ['MANIFEST_UNKNOWN','NAME_UNKNOWN','not found']): image_failures.append(suffix)
    for _ in range(40):
        exists=az('group','exists','--name',group,'--output','tsv').strip()
        if exists=='false':
            state.update(status='deleted' if not image_failures else 'group deleted; test image cleanup needs attention',completedAt=utc(),imageCleanupFailures=image_failures);save(EVIDENCE/'cleanup.json',state)
            if image_failures: raise RuntimeError('Test registry image cleanup needs attention')
            return
        time.sleep(30)
    raise RuntimeError('Temporary resource group deletion not confirmed within twenty minutes')

def validated_price_cache(meters,now=None):
    cache=json.loads((HERE/'retail-price-snapshot.json').read_text())
    age=((now or datetime.datetime.now(datetime.timezone.utc))-datetime.datetime.fromisoformat(cache['at'])).total_seconds()
    if not 0<=age<=3600 or cache['currency']!='INR reference rates': raise RuntimeError('Verified retail price snapshot expired; refresh official rates before provisioning')
    if set(cache['meters'])!=set(meters): raise RuntimeError('Incomplete retail price snapshot')
    for name,(meter_id,reference) in meters.items():
        item=cache['meters'][name]
        if item['meterId']!=meter_id or not 0<float(item['retailPrice'])<=reference*1.1: raise RuntimeError('Retail price snapshot does not fit approved meters and budget')
    return cache

def price_check():
    meters={'protocolVm':('93a93a26-e4d4-5edb-9112-896ae08dca12',10.6548),
            'browserVm':('acf78f73-2755-5fdd-8d90-d7a573c444da',21.3096),
            'postgresVcore':('650f7908-2a0c-5f6f-8105-8664d48df0bd',11.9987),
            'redis':('bf063fd6-9db7-5e24-bdef-9ac0bde98ed3',1.6318),
            'containerCpuSecond':('87620268-42d5-510b-8337-071b322131f8',0.0023),
            'containerMemoryGibSecond':('2b14d956-df03-522c-b6b7-aea5ff0ab675',0.0003)}
    found={}
    for name,(meter_id,reference) in meters.items():
        query={'currencyCode':"'INR'",'$filter':"meterId eq '"+meter_id+"' and armRegionName eq 'centralindia'"}
        try:
            with urllib.request.urlopen('https://prices.azure.com/api/retail/prices?'+urllib.parse.urlencode(query),timeout=45) as response: prices=json.load(response)['Items']
        except urllib.error.HTTPError as error:
            if error.code!=429: raise
            cache=validated_price_cache(meters)
            save(EVIDENCE/'retail-prices.json',{**cache,'recordedAt':utc(),'source':'Previously verified official Retail Prices API rates; live refresh returned HTTP 429','maximumCacheAgeSeconds':3600})
            print('Retail price API throttled. Using official rates verified less than one hour ago, within the approved conservative cost ceiling.',flush=True)
            return
        rates=[p for p in prices if p.get('type')=='Consumption' and p.get('tierMinimumUnits',0)==0 and not any(v in p['productName']+' '+p['skuName'] for v in ['Windows','Spot','Low Priority','Cloud Services'])]
        if not rates: raise RuntimeError('Current Azure price unavailable; cost review required')
        rate=min(rates,key=lambda p:p['retailPrice'])
        if rate['retailPrice']>reference*1.1: raise RuntimeError('Azure price increased beyond cost contingency; review required')
        found[name]={k:rate[k] for k in ['meterId','meterName','retailPrice','unitOfMeasure']}
    save(EVIDENCE/'retail-prices.json',{'at':utc(),'currency':'INR reference rates','meters':found})

def response_samples(peer,urls):
    script="import json,time,urllib.request\nout=[]\nfor url in "+repr(urls)+":\n for _ in range(5):\n  start=time.monotonic()\n  try:\n   with urllib.request.urlopen(url,timeout=10) as r: r.read(); status=r.status\n  except Exception: status=0\n  out.append({'url':url,'ms':(time.monotonic()-start)*1000,'status':status})\nprint(json.dumps(out))"
    return json.loads(peer.ssh('python3 -c '+shlex.quote(script)))

def record_ci_access():
    # Decode only public identity metadata from the CLI-issued ARM token; never save or print the token.
    access=data('account','get-access-token','--resource','https://management.azure.com/')['accessToken']
    payload=access.split('.')[1];claims=json.loads(base64.urlsafe_b64decode(payload+'='*(-len(payload)%4)))
    actor=claims['oid'];del access,payload,claims
    if not re.fullmatch(r'[a-f0-9-]{36}',actor,re.I): raise RuntimeError('Invalid CI principal identifier')
    assignments=data('role','assignment','list','--resource-group',PRODUCTION_GROUP,'--include-inherited')
    save(EVIDENCE/'ci-access.json',{'principalId':actor,'existingScopes':[{'role':v.get('roleDefinitionName'),'scope':v['scope']} for v in assignments if v.get('principalId')==actor]})
    return actor

def main():
    parser=argparse.ArgumentParser();parser.add_argument('operation',choices=['run','cleanup','access-check']);parser.add_argument('--run-id');args=parser.parse_args()
    if args.operation=='cleanup': return cleanup(valid_run(args.run_id))
    if os.environ.get('VISITOR_APPROVED')!='true' or os.environ.get('GITHUB_ACTIONS')!='true': raise RuntimeError('Cloud execution requires an explicitly approved manual CI dispatch')
    record_ci_access()
    if args.operation=='access-check':
        print('Read-only CI access check complete. No resources were created and no load traffic was sent.',flush=True)
        return
    run_id=valid_run(args.run_id) if args.run_id else 'vlt-'+datetime.datetime.now(datetime.timezone.utc).strftime('%y%m%d%H%M%S')+'-'+secrets.token_hex(3)
    group=group_name(run_id)
    pathlib.Path(os.environ['GITHUB_OUTPUT']).open('a').write('run_id='+run_id+'\n')
    print('Preflight: verifying the deployed version, retail prices and compute quota.',flush=True)
    production=data('containerapp','show','--resource-group',PRODUCTION_GROUP,'--name','mathema-backend')
    image=production['properties']['template']['containers'][0]['image']
    if image!=BASE_IMAGE: raise RuntimeError('Production version changed; review and re-pin before testing')
    run(['git','diff','--exit-code',BASE_REF,'--','app','server','package.json','package-lock.json','scripts/sync-env.cjs'])
    snapshot={'recordedAt':utc(),'backendImage':image,'revision':production['properties']['latestReadyRevisionName'],'scale':production['properties']['template']['scale'],'resources':production['properties']['template']['containers'][0]['resources']}
    save(EVIDENCE/'production-baseline.json',snapshot)
    price_check()
    usages=data('vm','list-usage','--location','centralindia')
    require_generator_quota(usages)
    key=WORK/'ssh-key';run(['ssh-keygen','-q','-t','ed25519','-N','','-f',key]);key.chmod(0o600)
    with urllib.request.urlopen('https://api.ipify.org',timeout=15) as response: runner_ip=response.read().decode().strip()
    ipaddress.IPv4Address(runner_ip)
    deadline=datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=4)
    expires=deadline.isoformat()
    save(EVIDENCE/'cost-sheet.json',{'budgetInr':2000,'trafficStopInr':1600,'cleanupReserveInr':400,'fixedAllowanceInr':400,'hourlyCeilingInr':200,'maximumLifetimeHours':4,'maximumEstimatedCommitmentInr':1200,'rateBasis':'Microsoft Retail Prices checked before provisioning; conservative ceiling includes maximum five backend instances, matching database/cache, two generators, frontend, networking, logging and contingency. INR reference rates are estimates; billing is delayed.'})
    provisioned_at=int(time.time()*1000)
    password=secrets.token_urlsafe(36);load_secret=secrets.token_hex(32);harness_key=secrets.token_hex(32)
    try:
        print('Preflight passed. Creating only the owned test resource group and isolated infrastructure.',flush=True)
        if args.run_id:
            require_owned_group(data('group','show','--name',group),run_id)
            if data('resource','list','--resource-group',group): raise RuntimeError('Pre-created test group must be empty before starting a new workload')
            az('group','update','--name',group,'--set','tags.expiresAt='+expires)
        else:
            az('group','create','--name',group,'--location','centralindia','--tags','purpose=visitor-signup-load-test','runId='+run_id,'expiresAt='+expires)
        outputs=deployment(group,HERE/'infra/foundation.bicep',{'runId':run_id,'runnerIp':runner_ip,'adminPublicKey':key.with_suffix('.pub').read_text().strip(),'databasePassword':password,'expiresAt':expires})
        print('Infrastructure created. Bootstrapping the protocol and browser generators.',flush=True)
        peers={name:VM(outputs[name+'Ip'],key) for name in ['protocol','browser']}
        # Host keys are learned only for the freshly provisioned, ownership-checked IPs.
        known=''
        for peer in peers.values():
            for _ in range(24):
                result=run(['ssh-keyscan','-T','5','-t','ed25519',peer.host],check=False)
                if result.returncode==0 and result.stdout.strip(): known+=result.stdout;break
                time.sleep(5)
            else: raise RuntimeError('New generator SSH never became available')
        (WORK/'known_hosts').write_text(known)
        archive=WORK/'harness.tar.gz';run(['tar','-czf',archive,'--exclude=node_modules','--exclude=private','--exclude=results','scripts/loadtest/visitor-signup'])
        for name,peer in peers.items():
            peer.ssh('sudo mkdir -p /opt/visitor && sudo chown visitor:visitor /opt/visitor')
            peer.put(archive,'/opt/visitor/harness.tar.gz');peer.ssh('cd /opt/visitor && tar -xzf harness.tar.gz && bash scripts/loadtest/visitor-signup/vm-setup.sh '+name,timeout=1800)
        token=data('acr','login','--name',REGISTRY,'--expose-token')['accessToken']
        login=run(['docker','login',REGISTRY+'.azurecr.io','--username','00000000-0000-0000-0000-000000000000','--password-stdin'],input=token)
        digest=az('acr','repository','show','--name',REGISTRY,'--image','mathema-backend:59bbd8a','--query','digest','--output','tsv').strip()
        print('Building the separate test images in CI.',flush=True)
        immutable=REGISTRY+'.azurecr.io/mathema-backend@'+digest
        backend=REGISTRY+f'.azurecr.io/visitor-signup-test/{run_id}-backend:test'
        frontend=REGISTRY+f'.azurecr.io/visitor-signup-test/{run_id}-frontend:test'
        api_url=f'https://{run_id}-api.{outputs["environmentDomain"]}/api/v1'
        web_url=f'https://{run_id}-web.{outputs["environmentDomain"]}'
        run(['docker','build','-f',HERE/'Dockerfile.test','--build-arg','BASE_IMAGE='+immutable,'-t',backend,'.'],timeout=1800);run(['docker','push',backend])
        run(['docker','build','-f',HERE/'Dockerfile.frontend','--build-arg','API_URL='+api_url,'-t',frontend,'.'],timeout=1800);run(['docker','push',frontend])
        redis_key=data('rest','--method','post','--url',f'https://management.azure.com/subscriptions/{SUBSCRIPTION}/resourceGroups/{group}/providers/Microsoft.Cache/redisEnterprise/{run_id}-redis/databases/default/listKeys?api-version=2025-04-01')['primaryKey']
        database_url=f'postgresql://visitor_admin:{password}@{outputs["postgresHostname"]}:5432/visitor_signup?sslmode=verify-full'
        redis_url=f'rediss://:{redis_key}@{outputs["redisHostname"]}:10000'
        print('Deploying the isolated frontend and backend; production remains configured as before.',flush=True)
        deployment(group,HERE/'infra/apps.bicep',{'runId':run_id,'backendImage':backend,'frontendImage':frontend,'registryServer':REGISTRY+'.azurecr.io','registryToken':token,'databaseUrl':database_url,'redisUrl':redis_url,'loadSecret':load_secret,'accessSecret':secrets.token_hex(48),'refreshSecret':secrets.token_hex(48),'protocolIp':outputs['protocolIp'],'browserIp':outputs['browserIp'],'expiresAt':expires})
        config={'runId':run_id,'liveUrl':'https://www.vedoraai.tech','apiUrl':api_url,'testWebUrl':web_url,'count':1000,'browserCount':20,'budgetInr':2000,'stopInr':1600,'harnessKey':harness_key,'loadSecret':load_secret,'databaseUrl':database_url,'collectorUrl':'http://10.87.1.4:8082','provisionedAt':provisioned_at,'baseCostInr':400,'hourlyCeilingInr':200}
        for name,peer in peers.items():
            file=WORK/(name+'-config.json');save(file,config if name=='protocol' else {k:v for k,v in config.items() if k not in ['loadSecret','databaseUrl']});peer.put(file,'/opt/visitor/private/config.json');peer.ssh('chmod 600 /opt/visitor/private/config.json')
        # Wait for migrations, Redis and both endpoints, from an allowed generator address.
        ready=False
        for _ in range(120):
            if datetime.datetime.now(datetime.timezone.utc)>=deadline: raise RuntimeError('Four-hour resource lifetime exhausted')
            response=peers['protocol'].ssh('curl --silent --fail --max-time 10 '+shlex.quote(api_url+'/health/ready'),check=False)
            if response.returncode==0:ready=True;break
            time.sleep(10)
        if not ready: raise RuntimeError('Isolated backend never became ready')
        print('Isolated readiness passed. Recording baseline and public resource inventory.',flush=True)
        baseline=response_samples(peers['protocol'],['https://www.vedoraai.tech/',api_url+'/health/ready'])
        save(EVIDENCE/'response-baseline.json',baseline)
        if any(v['status']!=200 for v in baseline): raise RuntimeError('Baseline website or isolated health requests failed')
        peers['browser'].ssh('cd /opt/visitor && nohup runtime/node-v24.19.0-linux-x64/bin/node scripts/loadtest/visitor-signup/vm-browser.cjs >results/browser.log 2>&1 </dev/null &')
        for _ in range(60):
            response=peers['browser'].ssh('test -s /opt/visitor/results/inventory.json',check=False)
            if response.returncode==0:break
            time.sleep(5)
        else:raise RuntimeError('Public resource inventory failed')
        peers['browser'].get('/opt/visitor/results/inventory.json',WORK/'inventory.json');peers['protocol'].put(WORK/'inventory.json','/opt/visitor/private/inventory.json')
        peers['protocol'].ssh('cd /opt/visitor && nohup runtime/node-v24.19.0-linux-x64/bin/node scripts/loadtest/visitor-signup/vm-run.cjs >results/runner.log 2>&1 </dev/null &')
        print('Generators started. Smoke validation precedes the 1,000-visitor workload.',flush=True)
        last_stage=None
        while datetime.datetime.now(datetime.timezone.utc)<deadline:
            phase=peers['protocol'].ssh('cat /opt/visitor/results/phase.json',check=False)
            if phase.returncode==0:
                current=json.loads(phase.stdout)
                stage=(current['phase'],'signup' if int(time.time()*1000)>=current['signupAt'] else 'arrival' if int(time.time()*1000)>=current['startsAt'] else 'armed')
                if stage!=last_stage: print(f'Workload progress: {stage[0]} / {stage[1]} / {current["count"]} visitors.',flush=True);last_stage=stage
            for name,peer in peers.items():
                failed=peer.ssh('test -e /opt/visitor/results/runner-failed -o -e /opt/visitor/results/browser-failed',check=False)
                if failed.returncode==0: raise RuntimeError(name+' generator failed; results are inconclusive')
            done=peers['protocol'].ssh('test -e /opt/visitor/results/finished',check=False)
            try:
                for resource_type,resource_name,metrics in [('Microsoft.App/containerApps',run_id+'-api',['UsageNanoCores','WorkingSetBytes','Replicas']),('Microsoft.DBforPostgreSQL/flexibleServers',run_id+'-pg',['cpu_percent','memory_percent','active_connections'])]:
                    identifier=f'/subscriptions/{SUBSCRIPTION}/resourceGroups/{group}/providers/{resource_type}/{resource_name}'
                    values=data('monitor','metrics','list','--resource',identifier,'--metric',*metrics,'--interval','PT1M','--aggregation','Average','Maximum')
                    with (EVIDENCE/'cloud-metrics.ndjson').open('a') as stream:stream.write(json.dumps({'at':utc(),'resource':resource_name,'metrics':values})+'\n')
            except RuntimeError:
                with (EVIDENCE/'monitoring-gaps.log').open('a') as stream:stream.write(utc()+' Azure metrics collection failed\n')
            if done.returncode==0:break
            time.sleep(30)
        else:raise RuntimeError('Four-hour lifetime exhausted; partial result is inconclusive')
        recovery=response_samples(peers['protocol'],['https://www.vedoraai.tech/',api_url+'/health/ready'])
        print('Workload finished. Reconciling evidence and checking recovery before cleanup.',flush=True)
        recovered=all(v['status']==200 and v['ms']<=max(2000,3*max(b['ms'] for b in baseline if b['url']==v['url'])) for v in recovery)
        save(EVIDENCE/'recovery.json',{'status':'passed' if recovered else 'failed','samples':recovery,'baseline':baseline})
        patch="const fs=require('node:fs'),{report}=require('/opt/visitor/scripts/loadtest/visitor-signup/report.cjs');const p='/opt/visitor/results/final.json',s=JSON.parse(fs.readFileSync(p));s.metadata.recovery="+json.dumps({'status':'passed' if recovered else 'failed','samples':len(recovery),'description':'Five live homepage and five isolated readiness requests compared with pre-load baseline'})+";if(s.status==='passed'&&!"+str(recovered).lower()+")s.status='failed';fs.writeFileSync(p,JSON.stringify(s));report(s,'/opt/visitor/results/main');"
        peers['protocol'].ssh('cd /opt/visitor && runtime/node-v24.19.0-linux-x64/bin/node -e '+shlex.quote(patch))
    finally:
        for name,peer in locals().get('peers',{}).items():
            try:peer.get('/opt/visitor/results',EVIDENCE/name)
            except Exception:pass
        original=sys.exc_info()[1]
        try: cleanup(run_id)
        except Exception as cleanup_error:
            save(EVIDENCE/'cleanup-error.json',{'status':'unconfirmed','reason':str(cleanup_error),'at':utc()})
            if original is None: raise
        # No credentials or parameter files enter the CI artifact.
        for file in WORK.glob('*config.json'):file.unlink(missing_ok=True)
        key.unlink(missing_ok=True);key.with_suffix('.pub').unlink(missing_ok=True)
    print('Test run finished; inspect the sanitized report before making any capacity claim.')

if __name__=='__main__':
    try:main()
    except Exception as error:
        save(EVIDENCE/'execution-status.json',{'status':'inconclusive','reason':str(error),'at':utc()})
        print('Test execution did not complete: '+str(error)+'; preserve partial evidence and do not claim 1,000-user capacity.')
        raise SystemExit(1)
