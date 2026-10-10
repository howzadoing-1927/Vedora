'use strict';
const menuButton = document.querySelector('.menu-toggle');
const mobileNav = document.getElementById('mobile-nav');
function closeMenu() { mobileNav.hidden = true; menuButton.setAttribute('aria-expanded', 'false'); menuButton.setAttribute('aria-label', 'Open navigation'); }
menuButton.addEventListener('click', () => { const opening = mobileNav.hidden; mobileNav.hidden = !opening; menuButton.setAttribute('aria-expanded', String(opening)); menuButton.setAttribute('aria-label', opening ? 'Close navigation' : 'Open navigation'); });
mobileNav.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
document.addEventListener('keydown', event => { if (event.key === 'Escape' && !mobileNav.hidden) { closeMenu(); menuButton.focus(); } });
const records = {
  september: { period: 'SEPTEMBER · QUADRATIC EQUATIONS', title: 'A good method. An incomplete answer.', intro: 'The student factorises correctly but gives only one of the two roots.', evidence: '(x − 2)(x − 3) = 0 → x = 2', source: 'Class worksheet · first attempt', strengthLabel: 'Going well', strength: 'Factorising this quadratic into two linear factors.', focusLabel: 'Needs attention', focus: 'Recognising that either factor can equal zero.', next: 'Ask: “What happens when the second factor is zero?”', check: 'Then use a similar question to check whether the student finds both roots independently.', caution: 'One attempt is a clue. It is not enough to label a student’s ability.' },
  november: { period: 'NOVEMBER · A LATER CHECK', title: 'The missing step appears in later work.', intro: 'On a new question, the student sets each factor to zero and records both roots.', evidence: '(x − 3)(x − 4) = 0 → x = 3 or x = 4', source: 'Follow-up worksheet · a different question', strengthLabel: 'Evidence of progress', strength: 'Both roots are now included, with the reasoning shown.', focusLabel: 'Worth checking next', focus: 'Whether this reasoning holds when the equation is presented differently.', next: 'Move from repeating the step to explaining it.', check: 'Ask the student why either factor can be zero, then try an equation that needs rearranging first.', caution: 'This attempt adds evidence of progress. Further work helps check how secure it is.' },
  january: { period: 'JANUARY · APPLYING THE IDEA', title: 'A familiar idea in an unfamiliar form.', intro: 'The student rearranges the equation, factorises it and finds both roots.', evidence: 'x² + 6 = 5x → (x − 2)(x − 3) = 0 → x = 2 or 3', source: 'Revision worksheet · a rearranged equation', strengthLabel: 'Going well', strength: 'Using the same reasoning after putting the equation into standard form.', focusLabel: 'A useful next challenge', focus: 'Choosing a method when a quadratic does not factorise easily.', next: 'Connect this method to the quadratic formula.', check: 'Use a carefully chosen new question to explore when another method is more useful.', caution: 'The next step changes with the evidence. Earlier difficulties remain context, not a permanent label.' }
};
const tabs = [...document.querySelectorAll('[data-record]')];
const fields = {period:'period',title:'title',intro:'intro',evidence:'evidence',source:'source','strength-label':'strengthLabel',strength:'strength','focus-label':'focusLabel',focus:'focus',next:'next',check:'check',caution:'caution'};
function selectRecord(tab, focus = false) {
  tabs.forEach(item => { const selected = item === tab; item.setAttribute('aria-selected', String(selected)); item.tabIndex = selected ? 0 : -1; });
  const record = records[tab.dataset.record];
  for (const [id, field] of Object.entries(fields)) document.getElementById('record-' + id).textContent = record[field];
  document.getElementById('record-panel').setAttribute('aria-labelledby', tab.id);
  if (focus) tab.focus();
}
tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectRecord(tab));
  tab.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next !== undefined) { event.preventDefault(); selectRecord(tabs[next], true); }
  });
});

const insightTabs = [...document.querySelectorAll('[data-insight]')];
function selectInsight(tab, focus = false) {
  insightTabs.forEach(item => {
    const selected = item === tab;
    item.setAttribute('aria-selected', String(selected));
    item.tabIndex = selected ? 0 : -1;
    document.getElementById(item.getAttribute('aria-controls')).hidden = !selected;
  });
  if (focus) tab.focus();
}
insightTabs.forEach((tab, index) => {
  tab.addEventListener('click', () => selectInsight(tab));
  tab.addEventListener('keydown', event => {
    let next;
    if (event.key === 'ArrowRight') next = (index + 1) % insightTabs.length;
    else if (event.key === 'ArrowLeft') next = (index - 1 + insightTabs.length) % insightTabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = insightTabs.length - 1;
    if (next !== undefined) { event.preventDefault(); selectInsight(insightTabs[next], true); }
  });
});
