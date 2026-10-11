(() => {
  'use strict';
  const section = document.getElementById('experience');
  const track = section?.querySelector('.journey-scroll-track');
  const stage = section?.querySelector('.journey-motion-stage');
  const scene = stage?.querySelector(':scope > .container');
  const heading = section?.querySelector('.section-heading');
  const journey = section?.querySelector('.learning-journey');
  if (!track || !stage || !journey || !window.matchMedia || !window.requestAnimationFrame) return;

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const papers = [...journey.querySelectorAll('.journey-stage')];
  const captions = [...journey.querySelectorAll('.motion-caption-content'), journey.querySelector('.journey-example')].filter(Boolean);
  const entries = [...document.querySelectorAll('.hero .demo-outer, .next-practice-sheet')];
  const header = document.querySelector('.header');
  const clamp = x => Math.max(0, Math.min(1, x));
  const range = (p, a, b) => clamp((p - a) / (b - a));
  const ease = x => x * x * (3 - 2 * x);
  let enabled = false, near = true, pinned = false, frame = 0, needsMeasure = true;
  let entryObserver, storyObserver, resizeObserver;
  let width = 1, height = 1, stickyTop = 0, scrollSpan = 1;
  let maxSage = 1, maxDeep = 1, deepX = 0, deepY = 0;
  let captionBoxes = [];
  const count = Math.max(papers.length, 1);
  const step = 0.72 / Math.max(count - 1, 1);

  // The dotted route stays in place; a second stroke traces the same path.
  journey.querySelectorAll('.journey-path').forEach(svg => {
    const path = svg.querySelector('path');
    if (!path) return;
    const highlight = path.cloneNode(false);
    highlight.removeAttribute('stroke-dasharray');
    highlight.setAttribute('pathLength', '100');
    highlight.setAttribute('class', 'journey-route-highlight');
    svg.appendChild(highlight);
  });

  function measure() {
    needsMeasure = false;
    // Measure the normal layout first, so long content never gets trapped.
    section.classList.remove('is-pinned', 'is-pinned-compact');
    const headerHeight = header?.getBoundingClientRect().height || 0;
    stickyTop = headerHeight + 12;
    const available = window.innerHeight - stickyTop - 16;
    const rawHeight = (scene?.getBoundingClientRect().height || journey.getBoundingClientRect().height) + 48;
    pinned = window.innerWidth > 1000 && available >= 460;
    if (pinned) {
      if (rawHeight > available) section.classList.add('is-pinned-compact');
      const sceneHeight = (scene?.getBoundingClientRect().height || journey.getBoundingClientRect().height) + 24;
      const stageHeight = Math.min(available, Math.max(sceneHeight, 460));
      scrollSpan = Math.max(1200, Math.min(1800, window.innerHeight * 2));
      section.style.setProperty('--journey-sticky-top', stickyTop + 'px');
      section.style.setProperty('--journey-stage-height', stageHeight + 'px');
      section.style.setProperty('--journey-track-height', stageHeight + scrollSpan + 'px');
      section.classList.add('is-pinned');
    }
    const bounds = stage.getBoundingClientRect();
    width = bounds.width; height = bounds.height;
    const mobile = window.innerWidth <= 680, tablet = !mobile && window.innerWidth <= 1000;
    const sageX = width * (mobile ? .48 : tablet ? .68 : .62);
    const sageY = height * (mobile ? .45 : tablet ? .38 : .52);
    deepX = width * (mobile ? .52 : tablet ? .65 : .76);
    deepY = height * (mobile ? .76 : tablet ? .70 : .68);
    maxSage = Math.hypot(Math.max(sageX, width - sageX), Math.max(sageY, height - sageY)) / 90 * 1.04;
    maxDeep = Math.hypot(Math.max(deepX, width - deepX), Math.max(deepY, height - deepY)) / 90 * 1.04;
    captionBoxes = captions.map(el => {
      const b = el.getBoundingClientRect();
      return {el, left:b.left - bounds.left - 10, right:b.right - bounds.left + 10, top:b.top - bounds.top - 7, bottom:b.bottom - bounds.top + 7};
    });
  }

  function paint() {
    frame = 0;
    if (!enabled) return;
    if (needsMeasure) measure();
    // All layout reads happen before writes. No work continues off screen.
    const bounds = track.getBoundingClientRect();
    const progress = pinned
      ? clamp((stickyTop - bounds.top) / scrollSpan)
      : clamp((window.innerHeight * .78 - bounds.top) / (height + window.innerHeight * .4));
    const sage = ease(range(progress, .05, .53));
    const deep = ease(range(progress, .62, .97));
    const deepScale = .001 + maxDeep * deep;
    const glint = Math.sin(Math.PI * range(progress, .23, .91));
    stage.style.setProperty('--bloom-sage', (.001 + maxSage * sage).toFixed(4));
    stage.style.setProperty('--bloom-deep', deepScale.toFixed(4));
    stage.style.setProperty('--route-offset', (100 - progress * 100).toFixed(2));
    stage.style.setProperty('--route-fill', (progress * 100).toFixed(2) + '%');
    stage.style.setProperty('--route-colour', deep > .5 ? '#d2c2b5' : '#7d5b45');
    stage.style.setProperty('--glint-opacity', (glint * .72).toFixed(3));
    stage.style.setProperty('--glint-y', (14 - glint * 28).toFixed(2) + 'px');
    stage.style.setProperty('--glint-rotate', (-15 + glint * 70).toFixed(2) + 'deg');
    stage.style.setProperty('--glint-scale', (.75 + glint * .25).toFixed(3));
    const current = Math.min(count - 1, Math.floor(progress * (count + 0.15)));
    papers.forEach((paper, i) => {
      const local = range(progress, i * step, i * step + 0.22);
      const lifted = ease(local);
      paper.style.setProperty('--paper-lift', (8 - lifted * 17).toFixed(2) + 'px');
      paper.style.setProperty('--paper-tilt', ((1 - lifted) * (i % 2 ? .7 : -.7)).toFixed(3) + 'deg');
      paper.classList.toggle('motion-current', i === current);
      paper.classList.toggle('motion-passed', i < current);
    });
    // Keep text readable while the dark circle passes through a caption.
    const radius = 90 * deepScale;
    captionBoxes.forEach(({el,left,right,top,bottom}) => {
      const nearX = Math.max(left - deepX, 0, deepX - right);
      const nearY = Math.max(top - deepY, 0, deepY - bottom);
      const nearest = Math.hypot(nearX, nearY);
      const farthest = Math.max(...[[left,top],[right,top],[left,bottom],[right,bottom]].map(([x,y]) => Math.hypot(x - deepX, y - deepY)));
      const dark = radius > farthest;
      el.classList.toggle('motion-caption-dark', dark);
      el.classList.toggle('motion-caption-crossing', !dark && radius > nearest);
    });
  }

  function requestPaint() {
    if (enabled && (near || needsMeasure) && !frame) frame = window.requestAnimationFrame(paint);
  }
  function resize() { needsMeasure = true; requestPaint(); }
  function start() {
    if (enabled || reduced.matches) return;
    enabled = true; near = true; needsMeasure = true;
    section.classList.add('has-journey-motion');
    if ('IntersectionObserver' in window) {
      storyObserver = new IntersectionObserver(changes => {
        near = changes.some(change => change.isIntersecting);
        if (near) requestPaint();
      }, {rootMargin:'160px 0px'});
      storyObserver.observe(track);
      entryObserver = new IntersectionObserver(changes => {
        changes.forEach(change => {
          if (change.isIntersecting) {change.target.classList.add('motion-entered');entryObserver.unobserve(change.target);}
        });
      }, {threshold:.08, rootMargin:'0px 0px -20px 0px'});
      entries.forEach(el => {el.classList.add('motion-entry');entryObserver.observe(el);});
    }
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(journey);
      if (heading) resizeObserver.observe(heading);
      if (header) resizeObserver.observe(header);
    }
    window.addEventListener('scroll', requestPaint, {passive:true});
    window.addEventListener('resize', resize, {passive:true});
    paint();
  }
  function stop() {
    enabled = false;
    if (frame) window.cancelAnimationFrame(frame);
    frame = 0;
    storyObserver?.disconnect(); entryObserver?.disconnect(); resizeObserver?.disconnect();
    window.removeEventListener('scroll', requestPaint); window.removeEventListener('resize', resize);
    section.classList.remove('has-journey-motion', 'is-pinned', 'is-pinned-compact');
    ['--bloom-sage','--bloom-deep','--route-offset','--route-fill','--route-colour','--glint-opacity','--glint-y','--glint-rotate','--glint-scale'].forEach(name => stage.style.removeProperty(name));
    papers.forEach(paper => {
      paper.classList.remove('motion-current','motion-passed');
      paper.style.removeProperty('--paper-lift'); paper.style.removeProperty('--paper-tilt');
    });
    captions.forEach(el => el.classList.remove('motion-caption-dark','motion-caption-crossing'));
    entries.forEach(el => el.classList.remove('motion-entry','motion-entered'));
  }
  const preferenceChanged = () => reduced.matches ? stop() : start();
  if (reduced.addEventListener) reduced.addEventListener('change', preferenceChanged);
  else reduced.addListener?.(preferenceChanged);
  document.fonts?.ready.then(resize);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) requestPaint(); });
  window.addEventListener('pagehide', () => {if (frame) window.cancelAnimationFrame(frame);frame = 0;});
  window.addEventListener('pageshow', resize);
  start();
})();
