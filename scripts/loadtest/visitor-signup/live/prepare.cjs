const c = require('./core.cjs');
const { makeRunId, buildIdentities } = require('./identities.cjs');

function firstPartyAssets(html, origin) {
  const base = origin.replace(/\/$/, '');
  const found = new Set();
  const re = /(?:href|src)=["']([^"']+)["']/gi;
  let match;
  while ((match = re.exec(html))) {
    let url = match[1].trim();
    if (!url || url.startsWith('data:') || url.startsWith('mailto:') || url.startsWith('javascript:')) continue;
    if (url.startsWith('#')) continue;
    if (url.startsWith('//')) url = `https:${url}`;
    else if (url.startsWith('/')) url = `${base}${url}`;
    else if (!/^https?:/i.test(url)) url = `${base}/${url.replace(/^\.\//, '')}`;
    if (!url.startsWith(base)) continue;
    found.add(url.split('#')[0]);
  }
  return [...found].slice(0, 40);
}

async function snapshotHomepage() {
  const start = Date.now();
  const res = await fetch(c.WEB, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
  const html = await res.text();
  const title = (html.match(/<title>([^<]+)<\/title>/i) || [])[1] || '';
  const assets = firstPartyAssets(html, c.WEB);
  return {
    url: c.WEB,
    status: res.status,
    ms: Date.now() - start,
    bytes: html.length,
    etag: res.headers.get('etag'),
    lastModified: res.headers.get('last-modified'),
    title,
    hasBrownCreamStyles: html.includes('styles.css?v=brown-cream-2'),
    assets,
  };
}

async function main() {
  c.requireLiveOptIn();
  if (c.exists('manifest.json') && process.env.VISITOR_RESUME !== '1') {
    throw new Error('Run directory already has a manifest; set VISITOR_RESUME=1 to reuse it');
  }
  const resuming = c.exists('manifest.json');
  const manifest = resuming
    ? c.read('manifest.json')
    : {
        runId: makeRunId(),
        startedAt: new Date().toISOString(),
        web: c.WEB,
        base: c.BASE,
        measured: [],
        smoke: [],
        browsers: [],
      };
  if (manifest.preparedAt) throw new Error('Preparation already complete');
  if (!resuming) {
    const ids = buildIdentities(manifest.runId);
    Object.assign(manifest, ids);
  }
  c.write('manifest.json', manifest);

  const homepage = await snapshotHomepage();
  c.write('homepage.json', homepage);
  if (homepage.status !== 200 || !/Vedora/.test(homepage.title) || !homepage.hasBrownCreamStyles) {
    throw new Error(`Live homepage snapshot unexpected: status=${homepage.status} title=${homepage.title}`);
  }

  const before = { at: new Date().toISOString(), homepage };
  for (const name of ['mathema-backend', 'mathema-corrector', 'mathema-math-helper']) {
    try {
      const app = await c.az(['containerapp', 'show', '-g', c.RG, '-n', name]);
      before[name] = {
        revision: app.properties.latestReadyRevisionName,
        resources: app.properties.template.containers[0].resources,
        scale: app.properties.template.scale,
        image: app.properties.template.containers[0].image,
      };
    } catch (e) {
      before[name] = { error: e.message.slice(0, 300) };
    }
  }
  before.pg = await c.az([
    'postgres',
    'flexible-server',
    'show',
    '-g',
    c.RG,
    '-n',
    c.PG_SERVER,
    '--query',
    '{sku:sku,storage:storage,state:state}',
  ]);
  before.pgMaxConnections = await c.az([
    'postgres',
    'flexible-server',
    'parameter',
    'show',
    '-g',
    c.RG,
    '--server-name',
    c.PG_SERVER,
    '--name',
    'max_connections',
    '--query',
    'value',
  ]);
  c.write('baseline.json', before);

  const ip = (await (await fetch('https://ifconfig.me', { signal: AbortSignal.timeout(15000) })).text()).trim();
  try {
    await c.az([
      'postgres',
      'flexible-server',
      'firewall-rule',
      'create',
      '-g',
      c.RG,
      '-s',
      c.PG_SERVER,
      '-n',
      c.FIREWALL_RULE,
      '--start-ip-address',
      ip,
      '--end-ip-address',
      ip,
    ]);
  } catch {
    await c.az([
      'postgres',
      'flexible-server',
      'firewall-rule',
      'update',
      '-g',
      c.RG,
      '-s',
      c.PG_SERVER,
      '-n',
      c.FIREWALL_RULE,
      '--start-ip-address',
      ip,
      '--end-ip-address',
      ip,
    ]);
  }
  manifest.preparedAt = new Date().toISOString();
  manifest.clientIp = ip;
  c.write('manifest.json', manifest);
  console.log(
    JSON.stringify({
      event: 'prepared',
      runId: manifest.runId,
      measured: manifest.measured.length,
      smoke: manifest.smoke.length,
      browsers: manifest.browsers.length,
      homepageTitle: homepage.title,
      assets: homepage.assets.length,
      backend: before['mathema-backend'],
      pgMaxConnections: before.pgMaxConnections,
    }),
  );
}

main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
