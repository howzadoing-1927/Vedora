(() => {
  'use strict';
  const questions = window.VedoraBoardPractice;
  const sheet = document.getElementById('practice-sheet');
  if (!questions || !sheet) return;

  const classButtons = [...document.querySelectorAll('[data-practice-class]')];
  const status = document.getElementById('practice-status');
  let chosenClass = new URLSearchParams(window.location.search).get('class') === '12' ? '12' : '10';
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const solutionSteps = row => row.steps?.length
    ? `<ol class="practice-solution-steps">${row.steps.map(step => `<li>${escape(step)}</li>`).join('')}</ol>` : '';

  function renderPractice() {
    const rows = questions[chosenClass].map(topic => ({topic:topic.topic, ...topic.practice[0]}));
    sheet.innerHTML = `<div class="practice-sheet-heading"><span class="brand-text">vedora.</span><span>Class ${chosenClass} Maths · 3 questions</span></div>
      <ol class="practice-sheet-questions">${rows.map((row, i) =>
        `<li class="practice-sheet-question"><span class="practice-question-number" aria-hidden="true">0${i + 1}</span><div class="practice-question-content"><span>${escape(row.topic)}</span><p>${escape(row.question)}</p>
        <div class="practice-question-tools"><details><summary>Need a hint?</summary><p>${escape(row.hint)}</p></details><details class="practice-answer"><summary>${row.steps?.length ? 'View worked solution' : 'Check your answer'}</summary>${solutionSteps(row)}<p>${row.steps?.length ? '<strong>Answer: </strong>' : ''}${escape(row.answer)}</p></details></div></div></li>`
      ).join('')}</ol>`;
    classButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.practiceClass === chosenClass)));
  }

  classButtons.forEach(button => button.addEventListener('click', () => {
    const nextClass = button.dataset.practiceClass;
    if (!questions[nextClass] || nextClass === chosenClass) return;
    chosenClass = nextClass;
    renderPractice();
    if (status) status.textContent = 'Class ' + chosenClass + ' Maths practice selected. Three questions with hints and answers are ready.';
  }));

  renderPractice();
})();
