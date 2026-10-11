const fs=require('node:fs');const path=require('node:path');const {privateJson}=require('./config.cjs');
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ms=v=>v==null?'unmeasured':`${Math.round(v)} ms`;
function chart(rows,key,label){
  const max=Math.max(1,...rows.map(r=>r[key]||0)),duration=Math.max(1,...rows.map(r=>r.second));
  const bars=rows.filter(r=>r[key]).map(r=>`<rect x="${50+r.second/duration*720}" y="${180-r[key]/max*140}" width="${Math.max(1,720/(duration+1))}" height="${r[key]/max*140}" fill="#2563eb"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 820 225" role="img" aria-label="${escape(label)}"><rect width="820" height="225" fill="white"/><text x="50" y="22" font-family="sans-serif" font-size="16">${escape(label)} (one-second bins)</text><path d="M50 40V180H780" fill="none" stroke="#64748b"/><text x="5" y="48" font-family="sans-serif" font-size="12">${max}</text>${bars}<text x="50" y="205" font-family="sans-serif" font-size="12">0</text><text x="690" y="205" font-family="sans-serif" font-size="12">${duration} seconds</text></svg>`;
}
function report(summary,dir){
  fs.mkdirSync(dir,{recursive:true});privateJson(path.join(dir,'summary.json'),summary);
  const liveCount=Object.entries(summary.endpoints).filter(([k])=>k.startsWith('live/')).reduce((n,[,r])=>n+r.count,0);
  const rows=[
    ['Live arrival and browsing','1,000 arrivals in ≤2 sec; errors <1%; p95 ≤2 sec; p99 ≤5 sec',`${summary.arrivals.observed} arrivals; spread ${ms(summary.arrivals.spreadMs)}`,liveCount,summary.liveBrowsing],
    ['Live registration-page access','errors <1%; p95 ≤2 sec; p99 ≤5 sec',`p95 ${ms(summary.registrationPageStats.p95)}; p99 ${ms(summary.registrationPageStats.p99)}; ${summary.registrationPageStats.failures} failures`,summary.registrationPageStats.count,summary.registrationPage],
    ['Isolated account creation','all 1,000 within 60 sec; processing p95 ≤15 sec; reconciled identities',`${summary.completedAccounts}/${summary.count}; processing p95 ${ms(summary.signupTiming.p95)}`,summary.completedAccounts,summary.isolatedSignup],
    ['Actual browser experience','10 mobile + 10 desktop; LCP p75 ≤2.5 sec, INP p75 ≤200 ms, CLS p75 ≤0.1',`scroll samples ${summary.scrolling.samples}; long tasks ${summary.scrolling.longTasks}`,summary.browserCount,summary.browserExperience],
    ['Generator validity','both generators evidenced; CPU/memory ≤85%; lag ≤1 sec',JSON.stringify(summary.generatorGroups),Object.values(summary.generatorGroups).reduce((n,v)=>n+v.samples,0),summary.validityReasons.some(r=>/Generator|Protocol generator/.test(r))?'inconclusive':'passed'],
    ['Recovery','health and baseline response recovered after load',summary.metadata.recovery?.description||'Collected separately by cloud orchestrator',summary.metadata.recovery?.samples??0,summary.metadata.recovery?.status||'inconclusive']
  ];
  const lines=[`# Visitor/signup load test — ${summary.runId}`,'',`Overall result: **${summary.status.toUpperCase()}**`,'',
    '| Workload | Target | Measured result | Samples | Status |','|---|---|---|---:|---|',...rows.map(r=>'| '+r.join(' | ')+' |'),'','## Request timings','',
    '| Environment / phase / endpoint | Requests | Failures | p50 | p95 | p99 |','|---|---:|---:|---:|---:|---:|',
    ...Object.entries(summary.endpoints).map(([k,v])=>`| ${k} | ${v.count} | ${v.failures} | ${ms(v.p50)} | ${ms(v.p95)} | ${ms(v.p99)} |`),'',
    '## Browser samples','', '| Profile / page | Sessions | LCP p75 | INP p75 | CLS p75 |','|---|---:|---:|---:|---:|',...Object.entries(summary.browserGroups).map(([k,v])=>`| ${k} | ${v.samples} | ${ms(v.lcp)} | ${ms(v.inp)} | ${v.cls??'unmeasured'} |`),'',
    `Signup-start spread: ${ms(summary.signupStarts.spreadMs)}. Capture-wait p95: ${ms(summary.captureWait.p95)}. Unique completed account IDs: ${summary.uniqueAccountIds}.`,
    `Transfer: ${JSON.stringify(summary.metadata.transferBytes||{scope:'unmeasured'})}.`,
    `Failure reasons: ${JSON.stringify(summary.failureReasons)}. Database reconciliation: ${JSON.stringify({accounts:summary.metadata.databaseAccounts,integrityMismatches:summary.metadata.integrityMismatchCount,reconciled:summary.metadata.reconciled})}.`,'',
    '## Burst charts','', '![Arrival burst](arrivals.svg)','![Signup-start burst](signup-starts.svg)','![Live requests per second](requests-per-second.svg)','',
    '## Validity and boundaries','',...summary.validityReasons.map(v=>`- ${v}`),...summary.boundaries.map(v=>`- ${v}`),'',
    'Timings include connections and transfer. First attempts determine success; no retry converts a failed request into a success. Azure instance/CPU/memory/database samples are saved in cloud-metrics.ndjson.',
    'This result does not certify production email delivery or production signup limits. A failed or inconclusive workload cannot support a 1,000-student capacity claim.',''];
  fs.writeFileSync(path.join(dir,'report.md'),lines.join('\n'));
  for(const [file,key,label]of[['arrivals.svg','arrivals','Visitor arrival burst'],['signup-starts.svg','signupStarts','Isolated signup start burst'],['requests-per-second.svg','liveRequests','Live requests per second']])fs.writeFileSync(path.join(dir,file),chart(summary.burstTimeline,key,label));
  const columns=['second','arrivals','signupStarts','liveRequests','isolatedRequests','failures'];fs.writeFileSync(path.join(dir,'burst.csv'),columns.join(',')+'\n'+summary.burstTimeline.map(r=>columns.map(k=>r[k]).join(',')).join('\n'));
  const table=(head,body)=>`<table><thead><tr>${head.map(v=>`<th>${escape(v)}</th>`).join('')}</tr></thead><tbody>${body.map(row=>`<tr>${row.map(v=>`<td>${escape(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  fs.writeFileSync(path.join(dir,'report.html'),`<!doctype html><html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Visitor test ${escape(summary.runId)}</title><style>body{font:16px system-ui;max-width:1200px;margin:30px auto;padding:20px;color:#1e293b}table{border-collapse:collapse;width:100%;font-size:13px}th,td{padding:9px;text-align:left;border-bottom:1px solid #ddd}h1{font-size:26px}img{max-width:100%}li{margin:8px 0}</style><h1>Visitor and signup test: ${escape(summary.status.toUpperCase())}</h1><p>${escape(summary.runId)}</p>${table(['Workload','Target','Measured','Samples','Status'],rows)}<h2>Burst and traffic</h2><img src="arrivals.svg"><img src="signup-starts.svg"><img src="requests-per-second.svg"><h2>Request timings</h2>${table(['Environment / phase / endpoint','Requests','Failures','p50','p95','p99'],Object.entries(summary.endpoints).map(([k,v])=>[k,v.count,v.failures,ms(v.p50),ms(v.p95),ms(v.p99)]))}<h2>Validity and boundaries</h2><ul>${[...summary.validityReasons,...summary.boundaries].map(v=>`<li>${escape(v)}</li>`).join('')}</ul><p>Production email delivery and production signup limits remain untested.</p></html>`);
}
if(require.main===module){report(JSON.parse(fs.readFileSync(process.argv[2])),process.argv[3]);}
module.exports={report,chart};
