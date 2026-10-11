#!/usr/bin/env python3
"""Prepare, then explicitly apply, access limited to one empty test resource group."""
import argparse, datetime, json, pathlib, re, secrets
from cloud import SUBSCRIPTION, PRODUCTION_GROUP, az, data, group_name, require_owned_group, save

CONTRIBUTOR='b24988ac-6180-42a0-ab88-20f7382dd24c'

def proposal(access):
    principal=access['principalId']
    if not re.fullmatch(r'[0-9a-f-]{36}',principal,re.I): raise RuntimeError('Invalid verified CI principal')
    production_scope=f'/subscriptions/{SUBSCRIPTION}/resourceGroups/{PRODUCTION_GROUP}'
    if not any(v['scope'].lower()==production_scope.lower() and v['role']=='Contributor' for v in access['existingScopes']):
        raise RuntimeError('Expected existing CI Contributor identity was not verified')
    run_id='vlt-'+datetime.datetime.now(datetime.timezone.utc).strftime('%y%m%d%H%M%S')+'-'+secrets.token_hex(3)
    return {'runId':run_id,'resourceGroup':group_name(run_id),'principalId':principal,'role':'Contributor','roleDefinitionId':CONTRIBUTOR,'scope':f'/subscriptions/{SUBSCRIPTION}/resourceGroups/{group_name(run_id)}','expiresAt':(datetime.datetime.now(datetime.timezone.utc)+datetime.timedelta(hours=4)).isoformat(),'productionPermissionChanges':False}

def apply(plan):
    run_id=plan['runId'];group=group_name(run_id)
    if plan.get('scope')!=f'/subscriptions/{SUBSCRIPTION}/resourceGroups/{group}' or plan.get('resourceGroup')!=group or plan.get('roleDefinitionId')!=CONTRIBUTOR:
        raise RuntimeError('Refusing an assignment outside the single test group')
    principal=plan['principalId']
    if not re.fullmatch(r'[0-9a-f-]{36}',principal,re.I): raise RuntimeError('Invalid CI principal')
    expiry=datetime.datetime.fromisoformat(plan['expiresAt'])
    remaining=(expiry-datetime.datetime.now(datetime.timezone.utc)).total_seconds()
    if not 0<remaining<=4*3600: raise RuntimeError('Access proposal expired or has an invalid lifetime')
    verified=data('role','assignment','list','--resource-group',PRODUCTION_GROUP,'--include-inherited')
    production_scope=f'/subscriptions/{SUBSCRIPTION}/resourceGroups/{PRODUCTION_GROUP}'
    if not any(v.get('principalId')==principal and v.get('roleDefinitionName')=='Contributor' and v['scope'].lower()==production_scope.lower() for v in verified):
        raise RuntimeError('The supplied principal no longer matches the verified production CI identity')
    exists=az('group','exists','--name',group,'--output','tsv').strip()=='true'
    if exists:
        require_owned_group(data('group','show','--name',group),run_id)
        if data('resource','list','--resource-group',group): raise RuntimeError('Bootstrap requires an empty owned test group')
    else:
        az('group','create','--name',group,'--location','centralindia','--tags','purpose=visitor-signup-load-test','runId='+run_id,'expiresAt='+plan['expiresAt'])
    current=data('role','assignment','list','--scope',plan['scope'])
    if not any(v.get('principalId')==principal and v.get('roleDefinitionName')=='Contributor' and v['scope'].lower()==plan['scope'].lower() for v in current):
        az('role','assignment','create','--assignee-object-id',principal,'--assignee-principal-type','ServicePrincipal','--role',CONTRIBUTOR,'--scope',plan['scope'])
    print('Temporary test-group access applied. Use this run identifier in the approved test CI: '+run_id)

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--ci-access',type=pathlib.Path);parser.add_argument('--plan',type=pathlib.Path,required=True);parser.add_argument('--apply',action='store_true');args=parser.parse_args()
    if args.apply: apply(json.loads(args.plan.read_text()))
    else:
        if not args.ci_access: raise SystemExit('--ci-access is required when preparing a proposal')
        plan=proposal(json.loads(args.ci_access.read_text()));save(args.plan,plan);print(json.dumps(plan,indent=2))
