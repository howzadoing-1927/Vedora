(() => {
  const examples = {
    '10': {
      topic:'Coordinate geometry', instruction:'CHOOSE THE COMPLETE WORKING',
      options:['√(3² + (−4)) = √5','√(3² + (−4)²) = 5'], correct:1,
      success:'Exactly. The coordinate differences are 3 and −4. Square both: 3² + (−4)² = 9 + 16 = 25. The distance is 5 units.',
      retry:'Keep the square on both coordinate differences. (−4)² is 16, so the distance is √(9 + 16) = 5 units.'
    },
    '12': {
      topic:'Parametric differentiation',
      options:['dy/dx = +1','dy/dx = −1'], correct:1,
      success:'Yes. d(cos t)/dt = −sin t, so dx/dt = −4 cos t sin t. Then dy/dt = 4 sin t cos t, and dy/dx = −1 at t = π/3.',
      retry:'Include the inner derivative: d(cos t)/dt = −sin t. That makes dx/dt negative, so dy/dx = −1, not +1.'
    }
  };
  let chosenClass = /(?:^|[?&])class=10(?:&|$)/.test(window.location?.search || '') ? '10' : '12';
  let activeStep = 'feedback';
  const stepOrder = ['feedback', 'practise', 'progress'];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const tabList = document.querySelector('.demo-tabs');
  const walkthrough = document.getElementById('walkthrough');
  const demoCard = walkthrough?.querySelector('.demo-card');
  let guidedTimer = 0;
  let guidedStartDelay = 0;
  let guidedStopped = false;
  let guidedEverStarted = false;
  let guidedRemaining = 0;
  let guidedStartedAt = 0;
  let hoverPaused = false;
  let focusPaused = false;
  let offscreenPaused = false;
  let hoverResumeTimer = 0;
  let sparkTimer = 0;
  let sparkMotion = null;
  let swapToken = 0;
  const tabSpark = tabList?.querySelector('.tab-spark');
  const dwellFor = step => step === 'feedback' ? 4200 : 3300;
  const practice = {
    '10': {selected:null, result:'', tried:false, solved:false},
    '12': {selected:null, result:'', tried:false, solved:false}
  };
  const panel = document.getElementById('demo-panel');
  const tabs = [...document.querySelectorAll('[data-step]')];
  const links = [...document.querySelectorAll('[data-demo-link]')];
  const validSteps = new Set(tabs.map(t => t.dataset.step));
  const disclaimer = document.getElementById('demo-disclaimer');
  const feedbackTabLabel = document.querySelector('[data-feedback-tab-label]');
  function practiceChoices(state, ariaLabel) {
    return `<div class="answer-options real-answer-options practise-stagger" data-stagger="3" role="radiogroup" aria-label="${ariaLabel}">${examples[chosenClass].options.map((a,i) => `<button class="answer-choice" role="radio" aria-checked="${state.selected === i}" tabindex="${state.selected === i || state.selected === null && i === 0 ? '0' : '-1'}" type="button" data-answer="${i}"><span class="choice-letter" aria-hidden="true">${i === 0 ? 'A' : 'B'}</span><span>${a}</span></button>`).join('')}</div>
      <div class="practise-actions practise-stagger" data-stagger="4"><button class="check-answer" type="button"${state.selected === null ? ' disabled' : ''}>Check my answer</button><p class="practice-result" role="status" aria-live="polite">${state.result}</p>
      <button class="demo-next" type="button" data-next="progress"${state.tried ? '' : ' hidden'}>See your practice path <span aria-hidden="true">→</span></button></div>`;
  }
  function gradingPreview(className) {
    const report = className === '10' ? 'class10-q31' : 'class12-q1';
    const card = window.VedoraGradingPreviews?.[className] || '<p>Open the full grading report to see the feedback and marking.</p>';
    return `<div class="product-grading-preview"><div class="grading-preview-caption"><span>FROM VEDORA’S GRADING REPORT</span><a href="./reports/${report}.html" target="_blank" rel="noopener">Open report <span aria-hidden="true">↗</span></a></div>${card}</div>`;
  }
  function realAnswerContent(state) {
    const meta = '<div class="question-meta real-answer-meta"><span>CBSE 2025 · Class 10</span><span>Q31 · Coordinate geometry</span></div>';
    if (activeStep === 'feedback') {
      return meta + `<div class="answer-proof-heading"><h3>Full marks.<br><em>One detail to catch.</em></h3><div class="vedora-grade"><span>VEDORA GRADING</span><strong>3<span>/3</span></strong></div></div>
        <figure class="answer-sheet-proof"><a class="source-sheet-window" href="./assets/class10-q31-working.png" target="_blank" rel="noopener" aria-label="Enlarge the original handwritten working, opens in a new tab"><span class="source-sheet-image-layer"><img src="./assets/class10-q31-working.png" width="1326" height="912" alt="Original working for question 31: BD is correctly found as square root of 2, but the intermediate line omits the square on negative 1."><svg class="source-sheet-annotation" viewBox="0 0 1326 912" fill="none" aria-hidden="true" focusable="false"><ellipse class="source-slip-ring" cx="730" cy="603" rx="53" ry="30" stroke="#6f4c38" stroke-width="4" stroke-dasharray="9 6"/><path d="M991 494C920 479 819 492 767 570m-5-21 5 21 21-7" stroke="#6f4c38" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="968" y="422" width="279" height="74" rx="13" fill="#f4f0ed" stroke="#a68673" stroke-width="2"/><text x="993" y="470" fill="#4b3325" font-family="DM Sans,Arial,sans-serif" font-size="37" font-weight="500">Missing ²</text></svg></span></a><figcaption><span>From the model answer sheet</span><a href="./assets/class10-q31-working.png" target="_blank" rel="noopener">Enlarge <span aria-hidden="true">↗</span></a></figcaption></figure>
        <div class="answer-source-links"><a href="./assets/class10-answer-sheet-2025.pdf#page=20" target="_blank" rel="noopener">Answer sheet · p. 20 <span aria-hidden="true">↗</span></a><a href="https://www.cbse.gov.in/cbsenew/model-answer.html" target="_blank" rel="noopener" aria-label="Verify the 2025 Class 10 Mathematics Standard model answer on CBSE's website, opens in a new tab">Verify on CBSE <span aria-hidden="true">↗</span></a></div>
        ${gradingPreview('10')}<div class="grading-correction"><span>THE NOTATION TO KEEP</span><div class="math corrected-distance" aria-label="Write BD equals square root of 1 squared plus negative 1 squared, equals square root of 2">BD = √(1² + (−1)<mark>²</mark>) = √2</div></div>
        <details class="answer-grading-details"><summary>Read Vedora’s full grading <span aria-hidden="true">+</span></summary><div class="answer-grading-body">
          <p class="grading-summary">Good use of the midpoint property. p and q are correct and the conclusion is correct. Be careful with notation when squaring negatives.</p>
          <h4>The question</h4><p>If A(6, 1), B(p, 2), C(9, 4) and D(7, q) are the vertices of parallelogram ABCD, find p and q. Then check whether ABCD is a rectangle.</p>
          <h4>What went well</h4><ul><li>Used the midpoint property of the diagonals.</li><li>Found p = 8 and q = 3 correctly.</li><li>Compared the diagonal lengths and correctly concluded that ABCD is not a rectangle.</li></ul>
          <h4>Why Vedora awarded 3/3</h4><p>All three method steps were shown: the midpoint of AC was found, the midpoints were equated to find p and q, and the diagonals were compared. The small notation slip in BD did not affect the numerical result.</p>
          <h4>What to improve</h4><p>Keep each squared term visible, especially when the coordinate difference is negative. Write (−1)² = 1.</p>
          <h4>The complete result</h4><p class="grading-math">p = 8, q = 3<br>AC = √(3² + 3²) = 3√2<br>BD = √(1² + (−1)²) = √2</p><p>The diagonals are unequal, so this parallelogram is not a rectangle.</p>
        </div></details>
        <button class="demo-next" type="button" data-next="practise">Try the next step yourself <span aria-hidden="true">→</span></button>`;
    }
    if (activeStep === 'practise') {
      return meta + `<div class="practice-hint practise-stagger" data-stagger="1"><span>Keep the square</span><div class="math">(−1)<mark>²</mark> = 1</div></div>
        <div class="practice-prompt practise-stagger" data-stagger="2"><p class="distance-practice-question">Find the distance between <strong>P(2, 3)</strong> and <strong>Q(5, −1)</strong>.</p></div>
        ${practiceChoices(state, 'Choose the complete distance calculation')}`;
    }
    return meta + `<ol class="practice-timeline" aria-label="From the marked attempt to your next question">
        <li><span class="progress-dot" aria-hidden="true">1</span><div><strong>Original · 3/3</strong><span class="math">BD = √(1² + (−1))</span></div></li>
        <li><span class="progress-dot" aria-hidden="true">2</span><div><strong>Keep this</strong><span class="math progress-work">(−1)² = 1</span></div></li>
        <li><span class="progress-dot ${state.solved ? 'done' : 'next'}" aria-hidden="true">${state.solved ? '✓' : '3'}</span><div><strong>${state.solved ? 'Checked' : state.tried ? 'Try again' : 'Your turn'}</strong>${state.solved ? '<span class="math">√(3² + (−4)²) = 5</span>' : state.tried ? '<p>Square both differences, including (−4).</p>' : ''}</div></li>
      </ol>
      <button class="demo-next" type="button" data-next="practise">${state.tried ? 'Revisit the question' : 'Try the practice question'} <span aria-hidden="true">→</span></button>`;
  }
  function class12AnswerContent(state) {
    const meta = '<div class="question-meta real-answer-meta"><span>Class 12 · Student attempt</span><span>Q1 · Differentiation</span></div>';
    if (activeStep === 'feedback') {
      return meta + `<div class="answer-proof-heading"><h3>A good method.<br><em>One sign to fix.</em></h3><div class="vedora-grade"><span>VEDORA GRADING</span><strong>1<span>/5</span></strong></div></div>
        <figure class="answer-sheet-proof"><a class="source-sheet-window class12-sheet-window" href="./assets/class12-q1-working.png" target="_blank" rel="noopener" aria-label="Enlarge the original Class 12 handwritten solution, opens in a new tab"><span class="source-sheet-image-layer"><img src="./assets/class12-q1-working.png" width="944" height="574" alt="The student writes dx over dt as positive 3a cos squared t sin t, then obtains dy over dx equals tan t and chooses negative 1. The missing minus sign begins in dx over dt."><svg class="source-sheet-annotation" viewBox="0 0 944 574" fill="none" aria-hidden="true" focusable="false"><ellipse class="source-slip-ring" cx="252" cy="98" rx="53" ry="34" stroke="#6f4c38" stroke-width="3" stroke-dasharray="7 5"/><path d="M664 283C530 288 435 205 292 136m4 17-4-17 18-2" stroke="#6f4c38" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="656" y="267" width="220" height="49" rx="9" fill="#f4f0ed" stroke="#a68673" stroke-width="1.5"/><text x="678" y="301" fill="#4b3325" font-family="DM Sans,Arial,sans-serif" font-size="29" font-weight="500">Missing −</text></svg></span></a><figcaption><span>The student’s original working</span><a href="./assets/class12-q1-working.png" target="_blank" rel="noopener">Enlarge <span aria-hidden="true">↗</span></a></figcaption></figure>
        <div class="answer-source-links"><a href="./assets/class12-differentiation-attempt.pdf#page=1" target="_blank" rel="noopener">Original attempt · p. 1 <span aria-hidden="true">↗</span></a></div>
        ${gradingPreview('12')}<div class="grading-correction"><span>THE CORRECTED FIRST STEP</span><div class="math corrected-distance">dx/dt = <mark>−</mark>3a cos²t sin t</div></div>
        <details class="answer-grading-details"><summary>Read Vedora’s full grading <span aria-hidden="true">+</span></summary><div class="answer-grading-body">
          <p class="grading-summary">You used parametric differentiation which is the right idea. You made a sign error when differentiating x = a cos³t and that led to a wrong final choice. Fix the sign and the answer becomes D (1).</p>
          <h4>The question</h4><p>For x = a cos³t and y = a sin³t, find dy/dx at t = 3π/4.</p><p>(A) −1 · (B) −1/√3 · (C) −√3 · (D) 1</p>
          <h4>What went well</h4><ul><li>Used dy/dx = (dy/dt)/(dx/dt).</li><li>Found dy/dt = 3a sin²t cos t correctly.</li><li>Evaluated tan(3π/4) correctly, although it followed an incorrect derivative.</li></ul>
          <h4>Why Vedora awarded 1/5</h4><p>Partial credit was given for the correct dy/dt. The missing negative sign in dx/dt affected the ratio and the final answer.</p>
          <h4>What to improve · Moderate</h4><p>When differentiating cos³t, include the inner derivative: d(cos t)/dt = −sin t. Practise powers of sine and cosine and check the sign at each step.</p>
          <h4>The complete result</h4><p class="grading-math">dx/dt = −3a cos²t sin t<br>dy/dt = 3a sin²t cos t<br>dy/dx = −tan t<br>At t = 3π/4: −tan(3π/4) = +1</p><p>The correct choice is D (1).</p>
          <a class="grading-source-report" href="./reports/class12-q1.html" target="_blank" rel="noopener">Open the full product report and solution <span aria-hidden="true">↗</span></a>
        </div></details><button class="demo-next" type="button" data-next="practise">Try the next step yourself <span aria-hidden="true">→</span></button>`;
    }
    if (activeStep === 'practise') {
      return meta + `<div class="practice-hint practise-stagger" data-stagger="1"><span>From the slip</span><div class="math">d(cos t)/dt = <mark>−sin t</mark></div></div>
        <div class="practice-prompt practise-stagger" data-stagger="2"><div class="math class12-practice-equation">x = 2 cos²t, y = 2 sin²t</div><p class="distance-practice-question">Find <strong>dy/dx</strong> at <strong>t = π/3</strong>.</p></div>
        ${practiceChoices(state, 'Choose dy/dx at t = π/3')}`;
    }
    return meta + `<ol class="practice-timeline" aria-label="From the marked attempt to your next question">
        <li><span class="progress-dot" aria-hidden="true">1</span><div><strong>Original · 1/5</strong><span class="math">dx/dt = +3a cos²t sin t</span></div></li>
        <li><span class="progress-dot" aria-hidden="true">2</span><div><strong>Corrected</strong><span class="math progress-work">dy/dx = −tan t → +1 at 3π/4</span></div></li>
        <li><span class="progress-dot ${state.solved ? 'done' : 'next'}" aria-hidden="true">${state.solved ? '✓' : '3'}</span><div><strong>${state.solved ? 'Checked' : state.tried ? 'Try again' : 'Your turn'}</strong>${state.solved ? '<span class="math">dy/dx = −1</span>' : state.tried ? '<p>d(cos t)/dt = −sin t.</p>' : ''}</div></li>
      </ol>
      <button class="demo-next" type="button" data-next="practise">${state.tried ? 'Revisit the question' : 'Try the practice question'} <span aria-hidden="true">→</span></button>`;
  }
  function renderExample(direction = 0) {
    const state = practice[chosenClass];
    tabs.forEach(t => {
      const selected = t.dataset.step === activeStep;
      t.setAttribute('aria-selected', String(selected));
      t.tabIndex = selected ? 0 : -1;
    });
    links.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.demoLink === activeStep)));
    panel.setAttribute('aria-labelledby', 'tab-' + activeStep);
    panel.setAttribute('data-real-answer', 'true');
    document.querySelectorAll('[data-class]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.class === chosenClass)));
    if (feedbackTabLabel) feedbackTabLabel.textContent = 'The feedback';
    if (disclaimer) disclaimer.textContent = activeStep === 'feedback'
      ? (chosenClass === '10' ? 'CBSE answer sheet · Feedback and marks by Vedora' : 'Student attempt · Feedback and marks by Vedora')
      : 'Follow-up example · Your practice result in this walkthrough';
    const content = chosenClass === '10' ? realAnswerContent(state) : class12AnswerContent(state);
    const html = `<div class="walkthrough-content real-answer-content${chosenClass === '12' ? ' class12-answer-content' : ''}">${content}</div>`;
    swapPanel(html, direction);
    placeTabIndicator();
  }

  function stepDirection(fromStep, toStep) {
    const from = stepOrder.indexOf(fromStep);
    const to = stepOrder.indexOf(toStep);
    if (from < 0 || to < 0 || from === to) return 0;
    return (to - from + stepOrder.length) % stepOrder.length === 2 ? -1 : 1;
  }

  function placeTabIndicator() {
    if (!tabList) return;
    const selected = tabs.find(t => t.getAttribute('aria-selected') === 'true') || tabs[0];
    const listBox = tabList.getBoundingClientRect();
    const tabBox = selected.getBoundingClientRect();
    tabList.style.setProperty('--tab-indicator-x', `${Math.round(tabBox.left - listBox.left + 3)}px`);
    tabList.style.setProperty('--tab-indicator-w', `${Math.max(44, Math.round(tabBox.width - 6))}px`);
  }

  function updateLoopMarks() {
    const idx = stepOrder.indexOf(activeStep);
    tabs.forEach((tab, i) => {
      tab.classList.toggle('is-loop-current', guidedEverStarted && !guidedStopped && i === idx);
      tab.classList.toggle('is-loop-done', guidedEverStarted && !guidedStopped && i < idx);
    });
  }

  function flySpark(fromStep, toStep) {
    if (!tabSpark || !tabList || reducedMotion.matches) return;
    const fromEl = tabs.find(t => t.dataset.step === fromStep)?.querySelector('.tab-beat');
    const toEl = tabs.find(t => t.dataset.step === toStep)?.querySelector('.tab-beat');
    if (!fromEl || !toEl) return;
    const list = tabList.getBoundingClientRect();
    const from = fromEl.getBoundingClientRect();
    const to = toEl.getBoundingClientRect();
    const fromX = from.left - list.left + from.width / 2 - 4;
    const fromY = from.top - list.top + from.height / 2 - 4;
    const toX = to.left - list.left + to.width / 2 - 4;
    const toY = to.top - list.top + to.height / 2 - 4;
    const midX = (fromX + toX) / 2;
    const midY = Math.min(fromY, toY) - 10;
    if (sparkTimer) window.clearTimeout(sparkTimer);
    if (sparkMotion) {
      sparkMotion.cancel();
      sparkMotion = null;
    }
    tabSpark.style.transition = 'none';
    tabSpark.style.left = `${fromX}px`;
    tabSpark.style.top = `${fromY}px`;
    tabSpark.classList.add('is-flying');
    const ease = 'cubic-bezier(0.22, 1, 0.36, 1)';
    if (typeof tabSpark.animate === 'function') {
      sparkMotion = tabSpark.animate([
        {left: `${fromX}px`, top: `${fromY}px`, opacity: 0, transform: 'scale(.7)'},
        {offset: .16, opacity: 1, transform: 'scale(1)'},
        {offset: .48, left: `${midX}px`, top: `${midY}px`, opacity: 1, transform: 'scale(1.06)'},
        {offset: .84, opacity: 1, transform: 'scale(1)'},
        {left: `${toX}px`, top: `${toY}px`, opacity: 0, transform: 'scale(.75)'}
      ], {duration: 720, easing: ease, fill: 'forwards'});
    } else {
      tabSpark.style.opacity = '1';
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          tabSpark.style.transition = `left .7s ${ease}, top .7s ${ease}, opacity .7s ${ease}`;
          tabSpark.style.left = `${toX}px`;
          tabSpark.style.top = `${toY}px`;
        });
      });
    }
    sparkTimer = window.setTimeout(() => {
      tabSpark.classList.remove('is-flying');
      if (sparkMotion) {
        sparkMotion.cancel();
        sparkMotion = null;
      }
    }, 780);
  }

  function finishSwap() {
    panel.querySelectorAll('.walkthrough-leave').forEach(el => el.remove());
    panel.querySelectorAll('.walkthrough-enter, .walkthrough-fade').forEach(el => {
      el.classList.remove('walkthrough-enter', 'walkthrough-fade', 'enter-forward', 'enter-back');
    });
    panel.classList.remove('is-swapping');
    panel.style.minHeight = '';
    demoCard?.classList.remove('is-step-changing');
  }

  function swapPanel(html, direction) {
    if (reducedMotion.matches || !direction) {
      panel.innerHTML = html;
      return;
    }
    finishSwap();
    const outgoing = panel.querySelector('.walkthrough-content');
    if (!outgoing) {
      panel.innerHTML = html;
      return;
    }
    const fromHeight = panel.getBoundingClientRect().height;
    panel.style.minHeight = fromHeight + 'px';
    panel.classList.add('is-swapping');
    demoCard?.classList.add('is-step-changing');
    outgoing.classList.add('walkthrough-leave', direction > 0 ? 'leave-forward' : 'leave-back');
    panel.insertAdjacentHTML('beforeend', html);
    const incoming = panel.querySelector('.walkthrough-content:last-of-type');
    incoming.classList.add('walkthrough-enter', direction > 0 ? 'enter-forward' : 'enter-back');
    const nextHeight = incoming.scrollHeight + (parseFloat(getComputedStyle(panel).paddingTop) || 0) + (parseFloat(getComputedStyle(panel).paddingBottom) || 0);
    requestAnimationFrame(() => { panel.style.minHeight = nextHeight + 'px'; });
    const token = ++swapToken;
    incoming.addEventListener('animationend', event => {
      if (event.target === incoming && token === swapToken) finishSwap();
    }, {once: true});
    window.setTimeout(() => { if (token === swapToken) finishSwap(); }, 980);
  }

  function restartTabBeat(duration) {
    if (!tabList) return;
    tabList.style.setProperty('--tab-dwell', `${duration}ms`);
    tabList.querySelectorAll('.tab-ring-fill').forEach(fill => {
      fill.style.animation = 'none';
    });
    const current = tabs.find(t => t.dataset.step === activeStep)?.querySelector('.tab-ring-fill');
    if (!current) return;
    void current.getBoundingClientRect();
    current.style.animation = '';
    updateLoopMarks();
  }

  function guidedHold() {
    return hoverPaused || focusPaused || offscreenPaused;
  }

  function pauseGuidedLoop() {
    if (guidedStopped) return;
    if (guidedTimer) {
      window.clearTimeout(guidedTimer);
      guidedTimer = 0;
      guidedRemaining = Math.max(200, guidedRemaining - (performance.now() - guidedStartedAt));
    }
    tabList?.classList.add('is-fill-paused');
  }

  function resumeGuidedLoop() {
    if (guidedStopped || guidedHold()) return;
    tabList?.classList.remove('is-fill-paused');
    scheduleGuidedLoop(guidedRemaining);
  }

  function stopGuidedLoop() {
    guidedStopped = true;
    hoverPaused = false;
    focusPaused = false;
    if (guidedTimer) window.clearTimeout(guidedTimer);
    if (guidedStartDelay) window.clearTimeout(guidedStartDelay);
    if (hoverResumeTimer) window.clearTimeout(hoverResumeTimer);
    if (sparkTimer) window.clearTimeout(sparkTimer);
    if (sparkMotion) {
      sparkMotion.cancel();
      sparkMotion = null;
    }
    guidedTimer = 0;
    guidedStartDelay = 0;
    tabList?.classList.remove('is-guided', 'is-fill-paused');
    demoCard?.classList.remove('is-guided');
    tabSpark?.classList.remove('is-flying');
    tabList?.querySelectorAll('.tab-ring-fill').forEach(fill => { fill.style.animation = ''; });
    tabs.forEach(tab => tab.classList.remove('is-loop-current', 'is-loop-done', 'is-arriving'));
  }

  function scheduleGuidedLoop(remaining) {
    if (guidedStopped || reducedMotion.matches || guidedHold()) return;
    guidedEverStarted = true;
    tabList?.classList.add('is-guided');
    demoCard?.classList.add('is-guided');
    tabList?.classList.remove('is-fill-paused');
    const ms = remaining ?? dwellFor(activeStep);
    if (remaining == null) restartTabBeat(ms);
    else updateLoopMarks();
    if (guidedTimer) window.clearTimeout(guidedTimer);
    guidedStartedAt = performance.now();
    guidedRemaining = ms;
    guidedTimer = window.setTimeout(() => {
      const next = stepOrder[(stepOrder.indexOf(activeStep) + 1) % stepOrder.length];
      changeStep(next, false, true);
      scheduleGuidedLoop();
    }, ms);
  }

  function beginGuidedLoop() {
    if (guidedStopped || guidedEverStarted || reducedMotion.matches) return;
    rearmGuide();
  }

  function rearmGuide() {
    if (reducedMotion.matches || guidedStopped) return;
    if (tabList?.matches(':hover') || panel?.matches(':hover')) hoverPaused = true;
    guidedEverStarted = true;
    tabList?.classList.add('is-guided');
    demoCard?.classList.add('is-guided');
    guidedRemaining = dwellFor(activeStep);
    if (guidedHold()) {
      if (guidedTimer) {
        window.clearTimeout(guidedTimer);
        guidedTimer = 0;
      }
      restartTabBeat(guidedRemaining);
      tabList?.classList.add('is-fill-paused');
      return;
    }
    scheduleGuidedLoop();
  }

  function setHoverPaused(on) {
    if (guidedStopped || !guidedEverStarted) return;
    if (on) {
      if (hoverResumeTimer) {
        window.clearTimeout(hoverResumeTimer);
        hoverResumeTimer = 0;
      }
      hoverPaused = true;
      pauseGuidedLoop();
      return;
    }
    hoverResumeTimer = window.setTimeout(() => {
      hoverPaused = false;
      resumeGuidedLoop();
    }, 60);
  }

  function changeStep(step, focus = false, fromGuide = false) {
    if (!validSteps.has(step)) return;
    if (step === activeStep) {
      if (!fromGuide) rearmGuide();
      if (focus) {
        panel.focus({preventScroll:true});
      }
      return;
    }
    const fromStep = activeStep;
    const direction = stepDirection(fromStep, step);
    flySpark(fromStep, step);
    activeStep = step;
    renderExample(direction);
    const arriving = tabs.find(t => t.dataset.step === step);
    tabs.forEach(t => t.classList.remove('is-arriving'));
    arriving?.classList.add('is-arriving');
    window.setTimeout(() => arriving?.classList.remove('is-arriving'), 560);
    updateLoopMarks();
    if (!fromGuide) rearmGuide();
    if (focus) {
      panel.focus({preventScroll:true});
      if (window.matchMedia('(max-width: 900px)').matches) {
        walkthrough.scrollIntoView({block:'start', behavior:reducedMotion.matches ? 'auto' : 'smooth'});
      }
    }
  }
  tabList?.addEventListener('click', e => {
    const tab = e.target.closest('[data-step]');
    if (!tab || !tabList.contains(tab)) return;
    changeStep(tab.dataset.step);
  });
  links.forEach(b => b.addEventListener('click', () => changeStep(b.dataset.demoLink, true)));
  tabList?.addEventListener('keydown', e => {
    const index = tabs.indexOf(document.activeElement);
    if (index < 0) return;
    let next = index;
    if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = tabs.length - 1;
    else return;
    e.preventDefault();tabs[next].focus();changeStep(tabs[next].dataset.step);
  });
  document.querySelector('.class-toggle')?.addEventListener('click', e => {
    const b = e.target.closest('[data-class]');
    if (!b || !examples[b.dataset.class] || b.dataset.class === chosenClass) return;
    chosenClass = b.dataset.class;
    document.querySelectorAll('[data-class]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderExample(0);
    rearmGuide();
  });
  function chooseAnswer(button) {
    const state = practice[chosenClass];
    state.selected = Number(button.dataset.answer);
    state.result = '';
    state.tried = false;
    state.solved = false;
    panel.querySelectorAll('[data-answer]').forEach(b => {
      b.setAttribute('aria-checked', String(b === button));b.tabIndex = b === button ? 0 : -1;
    });
    panel.querySelector('.check-answer').disabled = false;
    panel.querySelector('.practice-result').textContent = '';
    panel.querySelector('[data-next="progress"]').hidden = true;
  }
  panel.addEventListener('click', e => {
    if (panel.classList.contains('is-swapping')) finishSwap();
    const next = e.target.closest('[data-next]');
    if (next) {changeStep(next.dataset.next, true);return;}
    const answer = e.target.closest('[data-answer]');
    if (answer) {chooseAnswer(answer);return;}
    const state = practice[chosenClass];
    if (e.target.closest('.check-answer') && state.selected !== null) {
      const ex = examples[chosenClass];
      state.tried = true;state.solved = state.selected === ex.correct;
      state.result = state.solved ? ex.success : ex.retry;
      panel.querySelector('.practice-result').textContent = state.result;
      panel.querySelector('[data-next="progress"]').hidden = false;
    }
  });
  panel.addEventListener('keydown', e => {
    const button = e.target.closest('[data-answer]');
    if (!button) return;
    const options = [...panel.querySelectorAll('[data-answer]')];
    let i = options.indexOf(button);
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') i = (i + 1) % options.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') i = (i + options.length - 1) % options.length;
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = options.length - 1;
    else return;
    e.preventDefault();options[i].focus();chooseAnswer(options[i]);
  });
  renderExample(0);
  requestAnimationFrame(placeTabIndicator);
  window.addEventListener('resize', placeTabIndicator, {passive:true});
  if (walkthrough) {
    walkthrough.addEventListener('focusin', e => {
      if (guidedStopped || !guidedEverStarted) return;
      if (!e.target.closest('[data-answer], .check-answer, .practice-choices')) return;
      focusPaused = true;
      pauseGuidedLoop();
    });
    walkthrough.addEventListener('focusout', e => {
      if (e.relatedTarget?.closest('[data-answer], .check-answer, .practice-choices')) return;
      if (!focusPaused) return;
      focusPaused = false;
      resumeGuidedLoop();
    });
    [panel, tabList].forEach(el => {
      if (!el) return;
      el.addEventListener('pointerenter', () => setHoverPaused(true));
      el.addEventListener('pointerleave', () => setHoverPaused(false));
    });
    if ('IntersectionObserver' in window && !reducedMotion.matches) {
      const guide = new IntersectionObserver(entries => {
        const visible = entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .35);
        if (guidedStopped) return;
        if (!guidedEverStarted) {
          if (visible && !guidedStartDelay) {
            guidedStartDelay = window.setTimeout(() => {
              guidedStartDelay = 0;
              beginGuidedLoop();
            }, 200);
          } else if (!visible && guidedStartDelay) {
            window.clearTimeout(guidedStartDelay);
            guidedStartDelay = 0;
          }
          return;
        }
        offscreenPaused = !visible;
        if (offscreenPaused) pauseGuidedLoop();
        else resumeGuidedLoop();
      }, {threshold:[.35, .55]});
      guide.observe(walkthrough);
    }
    const onMotionPref = () => {
      if (reducedMotion.matches) stopGuidedLoop();
    };
    reducedMotion.addEventListener?.('change', onMotionPref);
  }
})();

const menu=document.querySelector('.menu-toggle');const mobileNav=document.getElementById('mobile-nav');
function closeMenu(){mobileNav.hidden=true;menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation');}
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';mobileNav.hidden=!open;menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');});
mobileNav.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeMenu));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!mobileNav.hidden){closeMenu();menu.focus();}});

(function(){
  const header=document.querySelector('.header');
  function headerOffset(){
    const pad=parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
    if(Number.isFinite(pad)&&pad>0) return pad;
    return header?.getBoundingClientRect().height||0;
  }
  function jumpTo(id){
    const el=document.getElementById(id);
    if(!el) return false;
    const top=Math.max(0,window.scrollY+el.getBoundingClientRect().top-headerOffset());
    const html=document.documentElement;
    const previous=html.style.scrollBehavior;
    html.style.scrollBehavior='auto';
    window.scrollTo({top,behavior:'instant'});
    if(history.pushState) history.pushState(null,'','#'+id);
    else location.hash=id;
    requestAnimationFrame(()=>{html.style.scrollBehavior=previous;});
    return true;
  }
  function onHashNav(e){
    const a=e.target.closest('a[href^="#"]');
    if(!a) return;
    const href=a.getAttribute('href');
    if(!href||href==='#') return;
    const id=href.slice(1);
    if(!document.getElementById(id)) return;
    e.preventDefault();
    jumpTo(id);
  }
  header?.addEventListener('click',onHashNav);
  document.querySelector('.footer-links')?.addEventListener('click',onHashNav);
})();
