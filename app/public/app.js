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
      options:['dx/dt = +4cos t sin t<br><small>so dy/dx = +1</small>','dx/dt = −4cos t sin t<br><small>so dy/dx = −1</small>'], correct:1,
      success:'Yes. dx/dt = −4cos t sin t and dy/dt = 4sin t cos t. Dividing gives −1 at t = π/3. You selected the working with the correct minus sign.',
      retry:'The inner derivative of cos t is −sin t. So dx/dt = −4cos t sin t. The numerator is positive, the denominator is negative, and dy/dx = −1.'
    }
  };
  let chosenClass = /(?:^|[?&])class=12(?:&|$)/.test(window.location?.search || '') ? '12' : '10';
  let activeStep = 'feedback';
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
  function gradingPreview(className) {
    const report = className === '10' ? 'class10-q31' : 'class12-q1';
    const card = window.VedoraGradingPreviews?.[className] || '<p>Open the full grading report to see the feedback and marking.</p>';
    return `<div class="product-grading-preview"><div class="grading-preview-caption"><span>FROM VEDORA’S GRADING REPORT</span><a href="./reports/${report}.html" target="_blank" rel="noopener">Open report <span aria-hidden="true">↗</span></a></div>${card}</div>`;
  }
  function realAnswerContent(state) {
    const meta = '<div class="question-meta real-answer-meta"><span>CBSE 2025 · Class 10</span><span>Q31 · Coordinate geometry</span></div>';
    if (activeStep === 'feedback') {
      return meta + `<div class="answer-proof-heading"><h3>Full marks.<br><em>One detail to catch.</em></h3><div class="vedora-grade"><span>VEDORA GRADING</span><strong>3<span>/3</span></strong></div></div>
        <figure class="answer-sheet-proof"><a class="source-sheet-window" href="./assets/class10-q31-working.png" target="_blank" rel="noopener" aria-label="Enlarge the original handwritten working, opens in a new tab"><span class="source-sheet-image-layer"><img src="./assets/class10-q31-working.png" width="1326" height="912" alt="Original working for question 31: BD is correctly found as square root of 2, but the intermediate line omits the square on negative 1."><svg class="source-sheet-annotation" viewBox="0 0 1326 912" fill="none" aria-hidden="true" focusable="false"><ellipse class="source-slip-ring" cx="730" cy="603" rx="53" ry="30" stroke="#496f38" stroke-width="4" stroke-dasharray="9 6"/><path d="M991 494C920 479 819 492 767 570m-5-21 5 21 21-7" stroke="#496f38" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="968" y="422" width="279" height="74" rx="13" fill="#f4f8e9" stroke="#8fa970" stroke-width="2"/><text x="993" y="470" fill="#254b31" font-family="DM Sans,Arial,sans-serif" font-size="37" font-weight="500">Missing ²</text></svg></span></a><figcaption><span>From the model answer sheet</span><a href="./assets/class10-q31-working.png" target="_blank" rel="noopener">Enlarge <span aria-hidden="true">↗</span></a></figcaption></figure>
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
      return meta + `<h3 class="walkthrough-progress-title">Same idea.<br><em>A fresh question.</em></h3><p class="practice-origin">From the feedback: keep the square on a negative difference.</p>
        <div class="square-rule-visual"><span>WHY THE SQUARE MATTERS</span><div class="math">(−1)<mark>²</mark> = (−1) × (−1) = 1</div></div>
        <p class="question-label">YOUR TURN · DISTANCE FORMULA</p><p class="distance-practice-question">Find the distance between <strong>P(2, 3)</strong> and <strong>Q(5, −1)</strong>.</p><p class="practice-choice-prompt">Which working keeps both squares?</p>
        <div class="answer-options real-answer-options" role="radiogroup" aria-label="Choose the complete distance calculation">${examples['10'].options.map((a,i) => `<button class="answer-choice" role="radio" aria-checked="${state.selected === i}" tabindex="${state.selected === i || state.selected === null && i === 0 ? '0' : '-1'}" type="button" data-answer="${i}"><span class="choice-letter" aria-hidden="true">${i === 0 ? 'A' : 'B'}</span><span>${a}</span></button>`).join('')}</div>
        <button class="check-answer" type="button"${state.selected === null ? ' disabled' : ''}>Check my answer</button><p class="practice-result" role="status" aria-live="polite">${state.result}</p>
        <button class="demo-next" type="button" data-next="progress"${state.tried ? '' : ' hidden'}>See your practice path <span aria-hidden="true">→</span></button>`;
    }
    const finalTitle = state.solved ? 'Your practice · checked' : state.tried ? 'Your practice · try again' : 'Your practice · next up';
    return meta + `<h3 class="walkthrough-progress-title">One detail.<br><em>A clearer next attempt.</em></h3><p class="walkthrough-progress-intro">Start with the answer-sheet feedback. The last step updates when you try the question here.</p>
      <ol class="practice-timeline" aria-label="The real answer-sheet feedback and your practice in this walkthrough">
        <li><span class="progress-dot" aria-hidden="true">1</span><div><strong>The original answer · Vedora 3/3</strong><p>Correct method and result. One squared term was left out of the notation.</p></div></li>
        <li><span class="progress-dot" aria-hidden="true">2</span><div><strong>The detail to carry forward</strong><span class="math progress-work">(−1)² = 1</span><p>Keep the brackets and the square in every step.</p></div></li>
        <li><span class="progress-dot ${state.solved ? 'done' : 'next'}" aria-hidden="true">${state.solved ? '✓' : '3'}</span><div><strong>${finalTitle}</strong>${state.solved ? '<span class="math">√(3² + (−4)²) = 5</span>' : ''}<p>${state.solved ? 'You kept both squares in this fresh question.' : state.tried ? 'Revisit the negative difference, then check your working again.' : 'Try a new pair of coordinates and keep both squares.'}</p></div></li>
      </ol><p class="progress-guidance">${state.solved ? 'A useful next step: solve another distance question without the choices.' : 'Small habits in your working can make the next attempt clearer.'}</p>
      <button class="demo-next" type="button" data-next="practise">${state.tried ? 'Revisit your practice' : 'Try the practice question'} <span aria-hidden="true">→</span></button>`;
  }
  function class12AnswerContent(state) {
    const meta = '<div class="question-meta real-answer-meta"><span>Class 12 · Student attempt</span><span>Q1 · Differentiation</span></div>';
    if (activeStep === 'feedback') {
      return meta + `<div class="answer-proof-heading"><h3>A good method.<br><em>One sign to fix.</em></h3><div class="vedora-grade"><span>VEDORA GRADING</span><strong>1<span>/5</span></strong></div></div>
        <figure class="answer-sheet-proof"><a class="source-sheet-window class12-sheet-window" href="./assets/class12-q1-working.png" target="_blank" rel="noopener" aria-label="Enlarge the original Class 12 handwritten solution, opens in a new tab"><span class="source-sheet-image-layer"><img src="./assets/class12-q1-working.png" width="944" height="574" alt="The student writes dx over dt as positive 3a cos squared t sin t, then obtains dy over dx equals tan t and chooses negative 1. The missing minus sign begins in dx over dt."><svg class="source-sheet-annotation" viewBox="0 0 944 574" fill="none" aria-hidden="true" focusable="false"><ellipse class="source-slip-ring" cx="252" cy="98" rx="53" ry="34" stroke="#496f38" stroke-width="3" stroke-dasharray="7 5"/><path d="M664 283C530 288 435 205 292 136m4 17-4-17 18-2" stroke="#496f38" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="656" y="267" width="220" height="49" rx="9" fill="#f4f8e9" stroke="#8fa970" stroke-width="1.5"/><text x="678" y="301" fill="#254b31" font-family="DM Sans,Arial,sans-serif" font-size="29" font-weight="500">Missing −</text></svg></span></a><figcaption><span>The student’s original working</span><a href="./assets/class12-q1-working.png" target="_blank" rel="noopener">Enlarge <span aria-hidden="true">↗</span></a></figcaption></figure>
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
      return meta + `<h3 class="walkthrough-progress-title">Same rule.<br><em>A new curve.</em></h3><p class="practice-origin">From the feedback: carry the minus sign through the chain rule.</p>
        <div class="square-rule-visual chain-rule-visual"><span>WHERE THE MINUS COMES FROM</span><div class="math">d(cos t)/dt = <mark>−sin t</mark></div><p>Differentiate the outer power, then multiply by the inner derivative.</p></div>
        <p class="question-label">YOUR TURN · PARAMETRIC DIFFERENTIATION</p><div class="math class12-practice-equation">x = 2 cos²t, y = 2 sin²t</div><p class="distance-practice-question">Find <strong>dy/dx</strong> at <strong>t = π/3</strong>.</p><p class="practice-choice-prompt">Which first step and result are correct?</p>
        <div class="answer-options real-answer-options" role="radiogroup" aria-label="Choose the correct derivative and slope">${examples['12'].options.map((a,i) => `<button class="answer-choice" role="radio" aria-checked="${state.selected === i}" tabindex="${state.selected === i || state.selected === null && i === 0 ? '0' : '-1'}" type="button" data-answer="${i}"><span class="choice-letter" aria-hidden="true">${i === 0 ? 'A' : 'B'}</span><span>${a}</span></button>`).join('')}</div>
        <button class="check-answer" type="button"${state.selected === null ? ' disabled' : ''}>Check my answer</button><p class="practice-result" role="status" aria-live="polite">${state.result}</p>
        <button class="demo-next" type="button" data-next="progress"${state.tried ? '' : ' hidden'}>See your practice path <span aria-hidden="true">→</span></button>`;
    }
    const finalTitle = state.solved ? 'Your practice · checked' : state.tried ? 'Your practice · try again' : 'Your practice · next up';
    return meta + `<h3 class="walkthrough-progress-title">Keep the sign.<br><em>Carry the idea forward.</em></h3><p class="walkthrough-progress-intro">Start with the student’s graded attempt. The last step updates when you answer the new question here.</p>
      <ol class="practice-timeline" aria-label="The student feedback and your practice in this walkthrough">
        <li><span class="progress-dot" aria-hidden="true">1</span><div><strong>The original attempt · Vedora 1/5</strong><span class="math">dx/dt = +3a cos²t sin t</span><p>The right method, but the missing minus sign changes the result.</p></div></li>
        <li><span class="progress-dot" aria-hidden="true">2</span><div><strong>With the first step corrected</strong><span class="math progress-work">dy/dx = −tan t → +1 at 3π/4</span><p>The inner derivative supplies the minus sign.</p></div></li>
        <li><span class="progress-dot ${state.solved ? 'done' : 'next'}" aria-hidden="true">${state.solved ? '✓' : '3'}</span><div><strong>${finalTitle}</strong>${state.solved ? '<span class="math">dy/dx = −1 for the new curve</span>' : ''}<p>${state.solved ? 'You chose the working with the correct minus sign and ratio.' : state.tried ? 'Revisit d(cos t)/dt, then check the two derivatives again.' : 'Try the same rule with a different power and a new value of t.'}</p></div></li>
      </ol><p class="progress-guidance">${state.solved ? 'Next challenge: differentiate a power of cosine without the choices, then check the sign.' : 'Follow the sign from the inner derivative to the final ratio.'}</p><button class="demo-next" type="button" data-next="practise">${state.tried ? 'Revisit your practice' : 'Try the practice question'} <span aria-hidden="true">→</span></button>`;
  }
  function renderExample() {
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
    panel.innerHTML = `<div class="walkthrough-content real-answer-content${chosenClass === '12' ? ' class12-answer-content' : ''}">${content}</div>`;
  }

  function changeStep(step, focus = false) {
    if (!validSteps.has(step)) return;
    activeStep = step;
    renderExample();
    if (focus) {
      panel.focus({preventScroll:true});
      if (window.matchMedia('(max-width: 900px)').matches) {
        document.getElementById('walkthrough').scrollIntoView({block:'start', behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'});
      }
    }
  }
  tabs.forEach(t => t.addEventListener('click', () => changeStep(t.dataset.step)));
  links.forEach(b => b.addEventListener('click', () => changeStep(b.dataset.demoLink, true)));
  document.querySelector('.demo-tabs').addEventListener('keydown', e => {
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
  document.querySelectorAll('[data-class]').forEach(b => b.addEventListener('click', () => {
    if (!examples[b.dataset.class]) return;
    chosenClass = b.dataset.class;
    document.querySelectorAll('[data-class]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    renderExample();
  }));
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
  renderExample();


})();

const menu=document.querySelector('.menu-toggle');const mobileNav=document.getElementById('mobile-nav');
function closeMenu(){mobileNav.hidden=true;menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-label','Open navigation');}
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';mobileNav.hidden=!open;menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'Close navigation':'Open navigation');});
mobileNav.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeMenu));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!mobileNav.hidden){closeMenu();menu.focus();}});
