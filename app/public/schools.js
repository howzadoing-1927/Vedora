'use strict';
const menuButton = document.querySelector('.menu-toggle');
const mobileNav = document.getElementById('mobile-nav');
function closeMenu() {
  mobileNav.hidden = true;
  menuButton.setAttribute('aria-expanded', 'false');
  menuButton.setAttribute('aria-label', 'Open navigation');
}
menuButton.addEventListener('click', () => {
  const opening = mobileNav.hidden;
  mobileNav.hidden = !opening;
  menuButton.setAttribute('aria-expanded', String(opening));
  menuButton.setAttribute('aria-label', opening ? 'Close navigation' : 'Open navigation');
});
mobileNav.querySelectorAll('a').forEach((link) => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !mobileNav.hidden) {
    closeMenu();
    menuButton.focus();
  }
});

const SESSION_KEY = 'mathema.analytics.session';
function sessionId() {
  try {
    let id = sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now());
      sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return 'anon';
  }
}
function track(eventType, payload) {
  try {
    const body = JSON.stringify({ eventType, payload, sessionId: sessionId() });
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/v1/analytics/public-events', new Blob([body], { type: 'application/json' }));
    }
  } catch { /* analytics must not affect the page */ }
}
track('schools.page.view', { path: location.pathname });
document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-track]');
  if (!el) return;
  track('schools.cta.click', { name: el.getAttribute('data-track'), path: location.pathname });
});
if ('IntersectionObserver' in window) {
  const seen = new Set();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting || entry.intersectionRatio < 0.5) return;
      const id = entry.target.id;
      if (!id || seen.has(id)) return;
      seen.add(id);
      track('schools.scroll.' + id, { path: location.pathname });
    });
  }, { threshold: 0.5 });
  document.querySelectorAll('main section[id]').forEach((section) => observer.observe(section));
}
