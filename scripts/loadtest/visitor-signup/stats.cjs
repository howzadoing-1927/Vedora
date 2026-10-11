function percentile(values, p) {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  return sorted.length ? sorted[Math.ceil(p * sorted.length)-1] : null;
}
function latencies(rows) {
  const values = rows.map(r => r.ms);
  return { count: rows.length, p50: percentile(values,.5), p75: percentile(values,.75),
    p95: percentile(values,.95), p99: percentile(values,.99), max: values.length ? Math.max(...values) : null,
    failures: rows.filter(r => !r.ok).length,
    errorsPercent: rows.length ? 100 * rows.filter(r => !r.ok).length / rows.length : null };
}
function spread(events, kind, count) {
  const starts = events.filter(e => e.type === kind).map(e => e.at);
  return { expected: count, observed: new Set(events.filter(e => e.type === kind).map(e => e.session)).size,
    spreadMs: starts.length ? Math.max(...starts)-Math.min(...starts) : null };
}
function safetyReason(events, now, databaseConnections, maxConnections) {
  const recent = events.filter(e => e.type === 'request' && e.at >= now-60000);
  // A full minute must have elapsed; one failed health probe is not a one-minute error rate.
  if (recent.length >= 20 && recent.some(e => e.at <= now-55000) &&
      recent.filter(e => !e.ok).length/recent.length > .05) return 'Over 5% request failures for one minute';
  if (maxConnections && databaseConnections >= .85 * maxConnections) return 'Database connection exhaustion approaching';
  return null;
}
function summarize(events, config, metadata = {}) {
  const requests = events.filter(e => e.type === 'request');
  const endpoints = {};
  for (const r of requests) {
    const key = `${r.environment}/${r.phase}/${r.endpoint}`;
    (endpoints[key] ||= []).push(r);
  }
  for (const key of Object.keys(endpoints)) endpoints[key] = latencies(endpoints[key]);
  const arrivals = spread(events,'arrival',config.count), signupStarts = spread(events,'signup_start',config.count);
  const completions = events.filter(e => e.type === 'complete' && e.ok);
  const sessions = new Set(completions.map(e => e.session)), ids = new Set(completions.map(e => e.accountId));
  const generator = events.filter(e => e.type === 'generator' && (!metadata.startsAt || e.at>=metadata.startsAt) && (!metadata.endsAt || e.at<=metadata.endsAt));
  const overloaded = generator.some(e => e.cpuPercent > 85 || e.memoryPercent > 85 || e.eventLoopLagMs > 1000);
  const reasons = [];const shared=[];
  // Exit 99 is a measured k6 threshold failure, rather than generator failure.
  if(metadata.protocolExit!==undefined&&![0,99].includes(metadata.protocolExit))shared.push('Protocol generator exited unsuccessfully');
  if (config.count !== 1000 || config.browserCount !== 20) shared.push('This is a smoke test, not the 1,000-user workload');
  if (arrivals.observed !== config.count || signupStarts.observed !== config.count) reasons.push('The full cohort did not start');
  if (arrivals.spreadMs > 2000 || signupStarts.spreadMs > 2000) reasons.push('Arrival or signup burst exceeded two seconds');
  if (!generator.some(e => e.source === 'protocol') || !generator.some(e => e.source === 'browser') || overloaded) shared.push('Generator capacity was insufficient or not evidenced');
  reasons.push(...shared);if (!metadata.observationComplete) reasons.push('Fifteen-minute browsing observation was not completed');
  const signupTiming = latencies(completions.map(e => ({ms:e.processingMs,ok:e.ok})));
  const apiRows = requests.filter(e => e.environment === 'isolated');
  const liveRows = requests.filter(e => e.environment === 'live');
  const apiGroups = Object.entries(endpoints).filter(([k]) => k.startsWith('isolated/'));
  const liveGroups = Object.entries(endpoints).filter(([k]) => k.startsWith('live/'));
  const livePass = liveRows.length > 0 && liveGroups.every(([,v]) => v.errorsPercent < 1 && v.p95 <= 2000 && v.p99 <= 5000);
  const signupPass = sessions.size === config.count && ids.size === sessions.size &&
    completions.every(e => e.emailMatches && e.gradeMatches && e.elapsedMs <= 60000) &&
    signupTiming.p95 <= 15000 && apiRows.length > 0 && apiGroups.every(([,v]) => v.errorsPercent < 1 && v.p95 <= 2000 && v.p99 <= 5000) && metadata.reconciled === true;
  const browserGroups = {};
  for (const profile of ['mobile','desktop']) for(const pageKind of ['home','register']) {
    const final=new Map();
    for(const e of events.filter(e=>e.type==='vitals'&&e.profile===profile&&e.environment==='live'&&e.pageKind===pageKind))final.set(e.session+'|'+e.metric+'|'+e.metricId,e);
    const samples=[...final.values()];
    browserGroups[profile+'/'+pageKind] = { samples: new Set(samples.map(e=>e.session)).size,
      lcp: percentile(samples.filter(e=>e.metric==='LCP').map(e=>e.value),.75),
      inp: percentile(samples.filter(e=>e.metric==='INP').map(e=>e.value),.75),
      cls: percentile(samples.filter(e=>e.metric==='CLS').map(e=>e.value),.75) };
  }
  const browserPass = Object.values(browserGroups).every(v => v.samples === 10 && v.lcp !== null && v.inp !== null && v.cls !== null && v.lcp <= 2500 && v.inp <= 200 && v.cls <= .1) && !events.some(e=>e.type==='browser_error');
  const baseTime=metadata.startsAt??requests.reduce((m,r)=>Math.min(m,r.at),Infinity);
  const minutes={};for(const e of requests){const minute=Math.floor((e.at-baseTime)/60000);if(minute<0)continue;const key=e.environment+'/'+minute;(minutes[key] ||= []).push(e);}
  const timeline=Object.entries(minutes).map(([key,rows])=>{const [environment,minute]=key.split('/');return {environment,minute:Number(minute),...latencies(rows)};}).sort((a,b)=>a.minute-b.minute);
  const seconds={};for(const e of events.filter(e=>['arrival','signup_start','request'].includes(e.type))){const second=Math.floor((e.at-baseTime)/1000);if(second<0)continue;const row=(seconds[second]||={second,arrivals:0,signupStarts:0,liveRequests:0,isolatedRequests:0,failures:0});if(e.type==='arrival')row.arrivals++;else if(e.type==='signup_start')row.signupStarts++;else{row[e.environment==='live'?'liveRequests':'isolatedRequests']++;if(!e.ok)row.failures++;}}
  const burstTimeline=Object.values(seconds).sort((a,b)=>a.second-b.second);
  const generatorGroups={};for(const source of ['protocol','browser']){const rows=generator.filter(e=>e.source===source);generatorGroups[source]={samples:rows.length,cpuMax:rows.length?Math.max(...rows.map(e=>e.cpuPercent)):null,memoryMax:rows.length?Math.max(...rows.map(e=>e.memoryPercent)):null,lagMax:rows.length?Math.max(...rows.map(e=>e.eventLoopLagMs)):null};}
  const failureReasons={};for(const e of events.filter(e=>e.type==='complete'&&!e.ok)){const reason=e.error||'Account identity or class mismatch';failureReasons[reason]=(failureReasons[reason]||0)+1;}
  const scroll=events.filter(e=>e.type==='scroll'&&e.environment==='live');
  const scrolling={samples:scroll.length,longTasks:scroll.reduce((n,e)=>n+(e.longTasks||0),0),frameP95Ms:percentile(scroll.map(e=>e.frameP95Ms),.95),frameMaxMs:scroll.length?Math.max(...scroll.map(e=>e.frameMaxMs)):null};
  const captureWait=latencies(completions.map(e=>({ms:e.captureWaitMs,ok:true})));
  const liveValid=!shared.length&&arrivals.observed===config.count&&arrivals.spreadMs<=2000;
  const signupValid=!shared.length&&signupStarts.observed===config.count&&signupStarts.spreadMs<=2000;
  const liveStatus=!liveValid?'inconclusive':!livePass?'failed':!metadata.observationComplete?'inconclusive':'passed';
  const signupStatus=!signupValid?'inconclusive':!signupPass?'failed':!metadata.observationComplete?'inconclusive':'passed';
  const browserStatus=shared.length?'inconclusive':browserPass?'passed':'failed';
  const registerRows=liveRows.filter(e=>e.endpoint==='/register');const registerStats=latencies(registerRows);
  const registrationSessions=new Set(registerRows.map(e=>e.session)).size;
  const registrationPage=!liveValid||!registerRows.length?'inconclusive':registerStats.errorsPercent>=1||registerStats.p95>2000||registerStats.p99>5000?'failed':registrationSessions!==config.count||!metadata.observationComplete?'inconclusive':'passed';
  const statuses=[liveStatus,registrationPage,signupStatus,browserStatus];
  const overall=shared.length?'inconclusive':statuses.includes('failed')?'failed':statuses.includes('inconclusive')?'inconclusive':'passed';
  if(registrationSessions!==config.count)reasons.push('Registration-page access was not evidenced for every visitor');
  return { timeline,burstTimeline,generatorGroups,scrolling,captureWait,failureReasons,registrationPage,registrationSessions,registrationPageStats:registerStats,runId: config.runId, measuredAt: new Date().toISOString(), count:config.count, browserCount:config.browserCount,
    status: overall,
    validityReasons: reasons, arrivals, signupStarts, completedAccounts:sessions.size, uniqueAccountIds:ids.size,
    liveBrowsing:liveStatus,
    isolatedSignup:signupStatus,
    browserExperience:browserStatus,
    signupTiming, browserGroups, endpoints, metadata,
    boundaries:['980 protocol journeys and 20 browser contexts; not 1,000 physical devices',
      'Live browsing; isolated signup with a signed test-only IP-bucket exception',
      'Real production email delivery and production IP-based signup capacity remain untested',
      'No submissions, uploads, AI grading or search-engine load'] };
}
module.exports = { percentile, latencies, spread, safetyReason, summarize };
