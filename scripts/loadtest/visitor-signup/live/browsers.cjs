const c = require('./core.cjs');

function playwright() {
  try {
    return require(c.path.join(c.ROOT, 'scripts/loadtest/visitor-signup/node_modules/playwright'));
  } catch {
    return require('playwright');
  }
}

async function withVitals(page) {
  await page.addInitScript(() => {
    window.__vedoraVitals = { lcp: null, cls: 0, longTasks: [], errors: [] };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) window.__vedoraVitals.lcp = entry.startTime;
      }).observe({ type: 'largest-contentful-paint', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__vedoraVitals.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__vedoraVitals.longTasks.push({ ms: entry.duration, at: entry.startTime });
        }
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      /* laboratory browsers without these entry types still record LCP via paints */
    }
  });
}

async function vitals(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = Object.fromEntries(performance.getEntriesByType('paint').map((e) => [e.name, e.startTime]));
    return {
      ...(window.__vedoraVitals || {}),
      ttfb: nav ? nav.responseStart : null,
      dcl: nav ? nav.domContentLoadedEventEnd : null,
      load: nav ? nav.loadEventEnd : null,
      fcp: paints['first-contentful-paint'] || null,
    };
  });
}

async function labSession(browser, profile, index, shotDir) {
  const report = {
    index,
    profile: profile.name,
    viewport: profile.viewport,
    environment: 'live-website',
    steps: [],
    errors: [],
    broken: [],
    console: [],
  };
  const context = await browser.newContext({
    viewport: profile.viewport,
    isMobile: !!profile.mobile,
    hasTouch: !!profile.mobile,
    userAgent: profile.userAgent,
  });
  const page = await context.newPage();
  await withVitals(page);
  page.on('pageerror', (e) => report.errors.push({ type: 'javascript', message: e.message }));
  page.on('console', (msg) => {
    if (msg.type() === 'error') report.console.push(msg.text());
  });
  page.on('response', (r) => {
    if (r.status() >= 400) report.broken.push({ url: r.url(), status: r.status(), type: r.request().resourceType() });
  });
  try {
    const t0 = Date.now();
    await page.goto(c.WEB + '/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForSelector('h1, main, .hero, #main', { timeout: 20000 });
    const visibleMs = Date.now() - t0;
    report.steps.push({ name: 'main_content_visible', ok: true, ms: visibleMs, environment: 'live-website' });
    await page.evaluate(async () => {
      window.scrollTo(0, document.body.scrollHeight * 0.4);
      await new Promise((r) => setTimeout(r, 400));
      window.scrollTo(0, document.body.scrollHeight * 0.8);
    });
    report.steps.push({ name: 'scroll', ok: true, environment: 'live-website' });

    const menu = page.locator('.menu-toggle, button[aria-label="Open navigation"]').first();
    if (await menu.count()) {
      const clickStart = Date.now();
      await menu.click();
      await page.locator('#mobile-nav, .mobile-nav').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
      report.steps.push({ name: 'open_menu', ok: true, ms: Date.now() - clickStart, environment: 'live-website' });
    }

    const faq = page.locator('#questions details, .faq-list details').first();
    if (await faq.count()) {
      await page.locator('#questions, .faq-section').first().scrollIntoViewIfNeeded();
      const clickStart = Date.now();
      await faq.locator('summary').click();
      report.steps.push({ name: 'open_faq', ok: true, ms: Date.now() - clickStart, environment: 'live-website' });
    }

    const register = page.locator('a[href="/register"], a[href="/onboarding"]').first();
    const clickStart = Date.now();
    await register.click();
    await page.waitForURL(/\/(register|onboarding|login)/, { timeout: 20000 });
    await page.getByRole('heading', { name: /create your student account|verify your email|welcome/i }).waitFor({ timeout: 20000 });
    report.steps.push({
      name: 'registration_page',
      ok: true,
      ms: Date.now() - clickStart,
      environment: 'live-website',
      url: page.url(),
    });
    await page.screenshot({ path: c.path.join(shotDir, `${profile.name}-${index + 1}.png`) });
    report.vitals = await vitals(page);
    report.vitals.lcp = report.vitals.lcp ?? visibleMs;
    report.interactionMs = report.steps.filter((s) => typeof s.ms === 'number' && s.name !== 'main_content_visible').map((s) => s.ms);
  } catch (e) {
    report.failed = true;
    report.errors.push({ type: 'flow', message: e.message });
    await page.screenshot({ path: c.path.join(shotDir, `${profile.name}-${index + 1}-fail.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
  return report;
}

async function runLab() {
  const { chromium } = playwright();
  const shotDir = c.path.join(c.requireDir(), 'browser-screenshots');
  c.fs.mkdirSync(shotDir, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch({ headless: true });
  const profiles = [
    ...Array.from({ length: 10 }, () => ({
      name: 'mobile',
      mobile: true,
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    })),
    ...Array.from({ length: 10 }, () => ({
      name: 'desktop',
      mobile: false,
      viewport: { width: 1365, height: 900 },
    })),
  ];
  const reports = [];
  for (let i = 0; i < profiles.length; i += 4) {
    const chunk = profiles.slice(i, i + 4);
    reports.push(
      ...(await Promise.all(chunk.map((profile, offset) => labSession(browser, profile, i + offset, shotDir)))),
    );
    c.write('browser-lab.json', reports);
  }
  await browser.close();
  return reports;
}

async function attachSignupIntercept(page, user, secret) {
  let testCode = null;
  const apiMatch = /\/auth\/(request-signup-otp|verify-signup-otp|finish-signup)/;
  await page.route(apiMatch, async (route) => {
    const request = route.request();
    const url = request.url();
    const target = url.includes('/api/v1/') ? url : `${c.BASE}${url.slice(url.indexOf('/auth/'))}`;
    const headers = {
      ...request.headers(),
      'x-vedora-loadtest': secret,
      'x-vedora-loadtest-email': user.email,
      origin: c.WEB,
    };
    delete headers['content-length'];
    const res = await fetch(target, {
      method: request.method(),
      headers,
      body: request.postData(),
      signal: AbortSignal.timeout(60000),
    });
    const body = await res.text();
    if (url.includes('request-signup-otp')) {
      try {
        const json = JSON.parse(body);
        testCode = (json.data ?? json).testCode || testCode;
      } catch {
        /* keep previous */
      }
    }
    const responseHeaders = {};
    res.headers.forEach((value, key) => {
      if (!['content-encoding', 'transfer-encoding'].includes(key)) responseHeaders[key] = value;
    });
    await route.fulfill({ status: res.status, headers: responseHeaders, body });
  });
  return () => testCode;
}

async function signupBrowser(browser, user, secret, shotDir, index) {
  const report = { email: user.email, environment: 'live-isolated-exception', steps: [], errors: [] };
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  const page = await context.newPage();
  const readCode = await attachSignupIntercept(page, user, secret);
  try {
    await page.goto(`${c.WEB}/onboarding`, { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.locator('input[type="email"]').fill(user.email);
    await page.getByRole('button', { name: /^Continue$/i }).click();
    await page.getByRole('heading', { name: /verify your email/i }).waitFor({ timeout: 30000 });
    const started = Date.now();
    let code = readCode();
    while (!code && Date.now() - started < 20000) {
      await c.delay(200);
      code = readCode();
    }
    if (!code) throw new Error('Did not capture testCode from intercepted OTP response');
    report.captureMs = Date.now() - started;
    await page.locator('input[autocomplete="one-time-code"]').fill(code);
    await page.getByRole('button', { name: /verify code/i }).click();
    await page.getByRole('heading', { name: /your details/i }).waitFor({ timeout: 30000 });
    await page.locator('input[autocomplete="name"]').fill(user.name);
    await page.locator('input[autocomplete="new-password"]').fill(user.password);
    await page.locator('input[placeholder="Re-enter password"]').fill(user.password);
    await page.getByRole('button', { name: `Class ${user.classLevel}`, exact: true }).click();
    await page.locator('input[placeholder="Your school"]').fill(user.schoolName);
    await page.getByRole('button', { name: /^Continue$/i }).click();
    if (user.classLevel === '12') {
      await page.getByRole('heading', { name: /pick your stream/i }).waitFor({ timeout: 20000 });
      await page.getByRole('button', { name: /PCM/i }).click();
      await page.getByRole('button', { name: /^Continue$/i }).click();
    }
    await page.getByRole('heading', { name: /promo code/i }).waitFor({ timeout: 20000 });
    await page.getByRole('button', { name: /^Skip$/i }).click();
    await page.waitForURL(/\/app\//, { timeout: 45000 });
    report.steps.push({ name: 'browser_signup_complete', ok: true, environment: 'live-isolated-exception' });
    await page.screenshot({ path: c.path.join(shotDir, `signup-${index + 1}.png`) });
  } catch (e) {
    report.failed = true;
    report.errors.push({ type: 'flow', message: e.message });
    await page.screenshot({ path: c.path.join(shotDir, `signup-${index + 1}-fail.png`) }).catch(() => {});
  } finally {
    await context.close();
  }
  return report;
}

async function runSignup(users, secret) {
  const { chromium } = playwright();
  const shotDir = c.path.join(c.requireDir(), 'browser-screenshots');
  c.fs.mkdirSync(shotDir, { recursive: true, mode: 0o700 });
  const browser = await chromium.launch({ headless: true });
  try {
    const reports = [];
    for (const [index, user] of users.entries()) {
      reports.push(await signupBrowser(browser, user, secret, shotDir, index));
      c.write('browser-signup.json', reports);
    }
    return reports;
  } finally {
    await browser.close();
  }
}

module.exports = { runLab, runSignup };
if (require.main === module) {
  const action = process.argv[2];
  (async () => {
    if (action === 'lab') {
      const reports = await runLab();
      console.log(JSON.stringify({ event: 'browser-lab', count: reports.length, failed: reports.filter((r) => r.failed).length }));
      return;
    }
    throw new Error('Use lab');
  })().catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  });
}
