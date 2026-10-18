(function () {
  'use strict';

  var QUESTIONS = [
    {
      id: 'q1',
      text: 'You put a metal spoon and a wooden spoon in the same hot tea. After 30 seconds, the metal spoon feels much hotter. Why?',
      options: {
        A: 'Metal has higher temperature than wood',
        B: 'Metal is a better conductor of heat than wood',
        C: 'Wood absorbs heat and becomes cooler',
        D: 'Tea transfers heat only to metals',
      },
      correct: 'B',
    },
    {
      id: 'q2',
      text: 'On a rainy day, roads look shiny and mirror-like from a distance, but not when you get closer. What is happening?',
      options: {
        A: 'Water on the road is acting like a mirror due to reflection',
        B: 'The road is actually becoming smoother when wet',
        C: 'Light is getting absorbed by the water',
        D: 'Rainwater contains special reflective chemicals',
      },
      correct: 'A',
    },
    {
      id: 'q3',
      text: 'Why do we feel colder when we step out of a swimming pool or bath, even if the air temperature is the same as the water?',
      options: {
        A: 'Water is always colder than air',
        B: 'Our body temperature suddenly drops',
        C: 'Evaporation of water from the skin takes heat away',
        D: 'Air pressure is higher outside the water',
      },
      correct: 'C',
    },
    {
      id: 'q4',
      text: 'A balloon filled with air rises slowly, but a helium-filled balloon rises fast. What is the real reason?',
      options: {
        A: 'Helium is lighter than air because its atoms are much smaller and lighter',
        B: 'Helium has a special property that pushes it upward',
        C: 'Air balloons have more weight due to the rubber',
        D: 'Helium balloons are filled with more gas',
      },
      correct: 'A',
    },
    {
      id: 'q5',
      text: 'Leaves are green, but in autumn many turn yellow, orange or red. The green colour does not just disappear. What is actually happening?',
      options: {
        A: 'The tree produces new coloured paints',
        B: 'Chlorophyll breaks down and other pigments become visible',
        C: 'Sunlight changes the colour of the leaves',
        D: 'The leaves dry up and change colour due to lack of water',
      },
      correct: 'B',
    },
    {
      id: 'q6',
      text: 'Why does your own recorded voice sound strange to you?',
      options: {
        A: 'The microphone changes the sound quality',
        B: 'You normally hear your voice partly through bone conduction (skull vibrations)',
        C: 'Recordings always make voices higher',
        D: 'Your brain cannot recognise your own voice in recordings',
      },
      correct: 'B',
    },
  ];

  var form = document.getElementById('ct-form');
  var list = document.getElementById('ct-questions');
  var errorEl = document.getElementById('ct-error');
  var submitBtn = document.getElementById('ct-submit');
  var resultEl = document.getElementById('ct-result');
  var intro = document.querySelector('.ct-intro');

  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'text') node.textContent = attrs[k];
        else if (k === 'className') node.className = attrs[k];
        else node.setAttribute(k, attrs[k]);
      });
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(c); });
    return node;
  }

  function renderQuestions() {
    var frag = document.createDocumentFragment();
    QUESTIONS.forEach(function (q, i) {
      var options = el('div', { className: 'ct-options' });
      Object.keys(q.options).forEach(function (letter) {
        options.appendChild(
          el('label', { className: 'ct-option' }, [
            el('input', { type: 'radio', name: q.id, value: letter, required: '' }),
            el('span', { className: 'ct-letter', 'aria-hidden': 'true', text: letter }),
            el('span', { text: q.options[letter] }),
          ])
        );
      });
      frag.appendChild(
        el('fieldset', { className: 'ct-card ct-q', id: 'card-' + q.id }, [
          el('legend', null, [
            el('span', { className: 'ct-qnum', text: 'QUESTION ' + (i + 1) + ' OF ' + QUESTIONS.length }),
            el('span', { className: 'ct-qtext', text: q.text }),
          ]),
          options,
        ])
      );
    });
    list.innerHTML = '';
    list.appendChild(frag);
  }

  function shareUrl() {
    return window.location.origin + '/curiosity-test';
  }

  function scoreLine(score) {
    if (score === QUESTIONS.length) return 'Brilliant! You got every one right. Your curiosity is clearly switched on.';
    if (score >= 4) return 'Great work! A couple of these were tricky — check the answers below.';
    if (score >= 2) return 'Good effort! Every answer below explains a little bit of everyday science.';
    return 'Thanks for trying! These were tricky — the answers below are worth a read.';
  }

  function saveResponse(payload) {
    var cfg = window.CURIOSITY_TEST_CONFIG || {};
    if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
      return Promise.reject(new Error('Curiosity Test storage is not configured'));
    }
    var url = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/' + (cfg.table || 'curiosity_test_responses');
    var attempt = function () {
      return fetch(url, {
        method: 'POST',
        headers: {
          apikey: cfg.supabaseAnonKey,
          Authorization: 'Bearer ' + cfg.supabaseAnonKey,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal',
        },
        body: JSON.stringify(payload),
        keepalive: true,
      }).then(function (res) {
        if (!res.ok) throw new Error('Save failed (' + res.status + ')');
      });
    };
    return attempt().catch(function () {
      return new Promise(function (r) { setTimeout(r, 1200); }).then(attempt);
    });
  }

  function renderResult(answers, score, saved) {
    var review = el('div', { className: 'ct-review' });
    QUESTIONS.forEach(function (q, i) {
      var mine = answers[q.id];
      var right = mine === q.correct;
      var dl = el('dl', null, [
        el('dt', { text: 'Your answer' }),
        el('dd', { className: right ? '' : 'ct-yours-wrong', text: mine + ') ' + q.options[mine] }),
        el('dt', { text: 'Correct' }),
        el('dd', { text: q.correct + ') ' + q.options[q.correct] }),
      ]);
      review.appendChild(
        el('article', { className: 'ct-rev' + (right ? '' : ' wrong') }, [
          el('div', { className: 'ct-rev-top' }, [
            el('span', { className: 'ct-qnum', text: 'QUESTION ' + (i + 1) }),
            el('span', { className: 'ct-badge', text: right ? '✓ Correct' : '✗ Not quite' }),
          ]),
          el('h3', { text: q.text }),
          dl,
        ])
      );
    });

    var shareText = 'I just took the 5-Minute Curiosity Test – Class 10 on Vedora. Try it (no login): ' + shareUrl();
    var wa = el('a', {
      className: 'ct-button ct-wa',
      href: 'https://wa.me/?text=' + encodeURIComponent(shareText),
      target: '_blank',
      rel: 'noopener',
    });
    wa.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>';
    wa.appendChild(document.createTextNode('Share with friends on WhatsApp'));

    var trial = el('p');
    trial.appendChild(document.createTextNode('Enjoyed thinking these through? Try Vedora for Maths — practise real CBSE questions and get feedback on your working. '));
    trial.appendChild(el('a', { className: 'ct-link', href: '/onboarding', text: 'Start your 7-day free trial' }));
    trial.appendChild(document.createTextNode('.'));

    resultEl.innerHTML = '';
    resultEl.appendChild(
      el('div', { className: 'ct-score' }, [
        el('p', { className: 'ct-eyebrow', text: 'YOUR SCORE' }),
        (function () {
          var n = el('div', { className: 'ct-score-num' });
          n.innerHTML = score + '<small>/' + QUESTIONS.length + '</small>';
          return n;
        })(),
        el('p', { text: scoreLine(score) }),
      ])
    );
    resultEl.appendChild(review);
    resultEl.appendChild(el('div', { className: 'ct-cta' }, [trial, wa]));
    if (!saved) {
      resultEl.appendChild(el('p', { className: 'ct-save-note', text: 'Note: we could not save your response right now, but your results above are complete.' }));
    }
    form.hidden = true;
    if (intro) intro.querySelector('.ct-lead').textContent = 'Here is how you did. Read through the answers below.';
    resultEl.hidden = false;
    window.scrollTo(0, 0);
    resultEl.focus({ preventScroll: true });
  }

  function showError(msg, focusEl) {
    errorEl.textContent = msg;
    errorEl.hidden = false;
    if (focusEl) {
      focusEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      var input = focusEl.matches('input') ? focusEl : focusEl.querySelector('input');
      if (input) setTimeout(function () { input.focus({ preventScroll: true }); }, 300);
    }
  }

  renderQuestions();

  form.addEventListener('change', function (e) {
    if (e.target && e.target.type === 'radio') {
      var card = document.getElementById('card-' + e.target.name);
      if (card) card.classList.remove('ct-missing');
    }
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errorEl.hidden = true;
    var data = new FormData(form);
    var name = String(data.get('name') || '').trim();
    if (!name) {
      showError('Please enter your name.', form.elements.name);
      return;
    }
    var answers = {};
    var firstMissing = null;
    QUESTIONS.forEach(function (q) {
      var v = data.get(q.id);
      var card = document.getElementById('card-' + q.id);
      if (v) {
        answers[q.id] = String(v);
        card.classList.remove('ct-missing');
      } else {
        card.classList.add('ct-missing');
        if (!firstMissing) firstMissing = card;
      }
    });
    if (firstMissing) {
      showError('Please answer all 6 questions.', firstMissing);
      return;
    }
    var score = QUESTIONS.reduce(function (s, q) { return s + (answers[q.id] === q.correct ? 1 : 0); }, 0);
    submitBtn.disabled = true;
    submitBtn.textContent = 'Checking…';
    var payload = {
      name: name.slice(0, 120),
      school: String(data.get('school') || '').trim().slice(0, 160) || null,
      phone: String(data.get('phone') || '').trim().slice(0, 20) || null,
      answers: answers,
      score: score,
    };
    saveResponse(payload)
      .then(function () { renderResult(answers, score, true); })
      .catch(function (err) {
        if (window.console) console.warn('[curiosity-test]', err && err.message);
        renderResult(answers, score, false);
      });
  });
})();
