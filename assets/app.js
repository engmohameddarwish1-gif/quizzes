/* =========================================================================
   محرّك الاختبارات — لا يحتاج سيرفر ولا تسجيل دخول ولا يخزّن أي بيانات.
   لإضافة اختبار جديد: ضيف ملف في data/ وضيفه في data/index.js (شوف README).
   ========================================================================= */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var MANIFEST = window.QUIZ_MANIFEST || [];
  var DATA = window.QUIZ_DATA || (window.QUIZ_DATA = {});

  var state = { quizId: null, quiz: null, qs: [], idx: 0, answers: [], committed: [], finished: false };

  var TYPE_LABEL = {
    mcq: 'اختيار من متعدد',
    truefalse: 'صح وغلط',
    fill: 'أكمل',
    describe: 'توصيف',
    match: 'رتب وتصنيف'
  };
  var TYPE_HINT = {
    mcq: 'اختر إجابة واحدة',
    truefalse: 'حدد صح أو غلط',
    fill: 'اكتب الكلمة الناقصة',
    describe: '',
    match: 'اختر التصنيف المناسب لكل عنصر'
  };
  var CHECK_TYPES = { fill: 1, describe: 1, match: 1 };

  /* ----------------------------- helpers ----------------------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  var DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;

  // مطابقة متسامحة: تشكيل، همزات، تاء مربوطة/هاء، ياء/ألف مقصورة، أرقام عربية، مسافات وعلامات
  function normalize(s) {
    if (s == null) return '';
    var out = String(s).toLowerCase().replace(DIACRITICS, '');
    out = out.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627');
    out = out.replace(/[\u0649\u0626]/g, '\u064A');
    out = out.replace(/\u0624/g, '\u0648');
    out = out.replace(/\u0629/g, '\u0647');
    out = out.replace(/[\u0660-\u0669]/g, function (d) { return String(d.charCodeAt(0) - 1632); });
    out = out.replace(/[\u06F0-\u06F9]/g, function (d) { return String(d.charCodeAt(0) - 1776); });
    out = out.replace(/[^\p{L}\p{N}\s]/gu, ' ');
    out = out.replace(/\s+/g, ' ').trim();
    return out;
  }

  function shuffle(a) {
    var r = a.slice();
    for (var i = r.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = r[i]; r[i] = r[j]; r[j] = t;
    }
    return r;
  }

  function promptHtml(text) {
    var t = esc(text || '');
    t = t.replace(/_{2,}/g, '<span class="blank"></span>');
    t = t.replace(/\{\{[^}]*\}\}/g, '<span class="blank"></span>');
    return t;
  }

  function nl(s) { return esc(s).replace(/\n/g, '<br>'); }

  /* --------------------------- quiz loading --------------------------- */
  function manifestEntry(id) {
    for (var i = 0; i < MANIFEST.length; i++) if (MANIFEST[i].id === id) return MANIFEST[i];
    return null;
  }

  function loadQuiz(id, cb) {
    if (DATA[id]) return cb(DATA[id]);
    var entry = manifestEntry(id);
    if (!entry) return cb(null);
    var s = document.createElement('script');
    s.src = entry.file + (window.QUIZ_VERSION ? ('?v=' + window.QUIZ_VERSION) : '');
    s.onload = function () { cb(DATA[id] || null); };
    s.onerror = function () { cb(null); };
    document.head.appendChild(s);
  }

  function prepare(quiz) {
    return shuffle(quiz.questions || []).map(function (q) {
      var c = {};
      for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) c[k] = q[k];
      if (q.type === 'mcq') {
        var correct = (typeof q.answer === 'number') ? q.answer : 0;
        c._options = shuffle((q.options || []).map(function (text, j) {
          return { text: text, ok: j === correct };
        }));
      }
      if (q.type === 'match') {
        c._items = shuffle((q.items || []).map(function (it) { return it; }));
      }
      return c;
    });
  }

  /* ------------------------------ routing ----------------------------- */
  function route() {
    var h = String(location.hash || '').replace(/^#\/?/, '');
    var m = /^q\/([A-Za-z0-9_-]+)/.exec(h);
    if (m) startQuiz(m[1]); else renderHome();
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function renderHome() {
    state.quiz = null; state.qs = []; state.answers = []; state.idx = 0;
    document.title = 'اختبارات';
    var html = '<div class="wrap">';
    html += '<div class="hero"><h1>اختبارات</h1><p>اختار الاختبار وابدأ. ترتيب الأسئلة والاختيارات بيتغير كل مرة، والتصحيح بيظهر بعد كل سؤال.</p></div>';
    if (!MANIFEST.length) {
      html += '<div class="empty">مفيش اختبارات متاحة لسه.</div>';
    } else {
      html += '<div class="qlist">';
      MANIFEST.forEach(function (m) {
        var count = m.count ? ('<span class="tag">' + m.count + ' سؤال</span>') : '';
        html += '<a class="qitem" href="#/q/' + esc(m.id) + '">'
             +  '<h2>' + esc(m.title) + '</h2>'
             +  (m.subtitle ? '<p>' + esc(m.subtitle) + '</p>' : '')
             +  '<div class="tags">' + count + '<span class="tag">بدون تسجيل</span><span class="tag">تصحيح فوري</span></div>'
             +  '</a>';
      });
      html += '</div>';
    }
    html += '<p class="foot">الاختبار بيشتغل من غير تسجيل دخول، ومش بيحفظ أي إجابات.</p>';
    html += '</div>';
    app.innerHTML = html;
    window.scrollTo(0, 0);
  }

  function startQuiz(id) {
    loadQuiz(id, function (quiz) {
      if (!quiz) {
        app.innerHTML = '<div class="wrap"><div class="empty">الاختبار مش موجود. <a href="#/">ارجع للقائمة</a></div></div>';
        return;
      }
      state.quizId = id;
      state.quiz = quiz;
      state.qs = prepare(quiz);
      state.answers = new Array(state.qs.length);
      state.committed = new Array(state.qs.length);
      state.idx = 0;
      state.finished = false;
      document.title = quiz.title || 'اختبار';
      if (!state.qs.length) {
        app.innerHTML = '<div class="wrap"><div class="empty">الاختبار ده مفيهوش أسئلة لسه.</div></div>';
        return;
      }
      renderQuestion();
    });
  }

  /* ---------------------------- question UI --------------------------- */
  function renderQuestion(keepScroll) {
    var q = state.qs[state.idx];
    var total = state.qs.length;
    var pct = Math.round((state.idx / total) * 100);
    var saved = state.answers[state.idx];
    var done = !!state.committed[state.idx];
    var res = done ? grade(q, saved) : null;

    var okCount = 0, badCount = 0;
    for (var ci = 0; ci < state.qs.length; ci++) {
      if (state.committed[ci]) {
        if (grade(state.qs[ci], state.answers[ci]).score === 1) okCount++; else badCount++;
      }
    }
    pct = total ? Math.round(((okCount + badCount) / total) * 100) : 0;

    var html = '';
    html += '<header class="topbar"><div class="topbar-in">'
         +   '<button class="icon-btn" data-act="topback" aria-label="رجوع">&#8594;</button>'
         +   '<div class="tb-title"><span class="tb-name">' + esc(state.quiz.title) + '</span></div>'
         + '</div><div class="progress"><i style="width:' + pct + '%"></i></div>'
         + '<div class="qstatus" aria-live="polite">'
         +   '<span>سؤال <b>' + (state.idx + 1) + '</b> من <b>' + total + '</b></span>'
         +   '<span class="qs-score"><span class="qs-ok">صح <b>' + okCount + '</b></span>'
         +   (badCount ? '<span class="qs-bad">غلط <b>' + badCount + '</b></span>' : '')
         +   '</span>'
         + '</div></header>';

    html += '<main class="wrap"><div class="qcard">';
    html += '<div class="qmeta"><span class="chip">' + esc(TYPE_LABEL[q.type] || 'سؤال') + '</span>'
         +  (TYPE_HINT[q.type] ? '<span class="qhint">' + esc(TYPE_HINT[q.type]) + '</span>' : '')
         +  '</div>';
    html += '<div class="qtext">' + promptHtml(q.q) + '</div>';

    if (q.type === 'mcq') {
      html += '<div class="opts">';
      (q._options || []).forEach(function (o, i) {
        var cls = '';
        if (done) {
          if (i === saved) cls = o.ok ? ' ok' : ' bad';
          else if (o.ok) cls = ' reveal';
        } else if (saved === i) {
          cls = ' sel';
        }
        html += '<button type="button" class="opt' + cls + (done ? ' locked' : '') + '" data-act="' + (done ? 'noop' : 'opt') + '" data-i="' + i + '" role="radio" aria-checked="' + (saved === i) + '">'
             +  '<span class="mark"></span><span class="txt">' + esc(o.text) + '</span></button>';
      });
      html += '</div>';
    }

    if (q.type === 'truefalse') {
      html += '<div class="tf">';
      [{ v: true, label: 'صح', ico: '&#10003;' }, { v: false, label: 'غلط', ico: '&#10007;' }].forEach(function (b) {
        var cls = '';
        if (done) {
          if (saved === b.v) cls = (q.answer === b.v) ? ' ok' : ' bad';
          else if (q.answer === b.v) cls = ' reveal';
        } else if (saved === b.v) {
          cls = ' sel';
        }
        html += '<button type="button" class="tf-btn' + cls + (done ? ' locked' : '') + '" data-act="' + (done ? 'noop' : 'tf') + '" data-v="' + (b.v ? '1' : '0') + '">'
             +  '<span class="ico">' + b.ico + '</span>' + b.label + '</button>';
      });
      html += '</div>';
    }

    if (q.type === 'fill' || q.type === 'describe') {
      if (q.type === 'describe' && (q.desc || q.description)) {
        html += '<div class="desc"><span class="lbl">الوصف</span>' + esc(q.desc || q.description) + '</div>';
      }
      var icls = done ? (res.score === 1 ? ' ok' : ' bad') : '';
      html += '<input class="answer-input' + icls + '" data-act="text" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" '
           +  (done ? 'disabled ' : '')
           +  'placeholder="اكتب الإجابة هنا" value="' + esc(typeof saved === 'string' ? saved : '') + '">';
      if (q.hint && !done) html += '<p class="hintline">تلميح: ' + esc(q.hint) + '</p>';
    }

    if (q.type === 'match') {
      html += '<div class="mitems">';
      (q._items || []).forEach(function (it, i) {
        var a = (saved && saved[i]) || {};
        html += '<div class="mitem"><div class="mterm">' + esc(it.text) + '</div><div class="mfields">';
        (q.fields || []).forEach(function (f) {
          var given = a[f.key] || '';
          var target = (it.answers && it.answers[f.key]) || '';
          var fcls = '';
          if (done) fcls = (given && normalize(given) === normalize(target)) ? ' ok' : ' bad';
          html += '<label class="mfield' + fcls + '"><span>' + esc(f.label) + '</span><select data-act="' + (done ? 'noop' : 'sel') + '" data-item="' + i + '" data-field="' + esc(f.key) + '"' + (done ? ' disabled' : '') + '>'
               +  '<option value="">— اختر —</option>';
          (f.options || []).forEach(function (op) {
            html += '<option value="' + esc(op) + '"' + (given === op ? ' selected' : '') + '>' + esc(op) + '</option>';
          });
          html += '</select></label>';
        });
        html += '</div></div>';
      });
      html += '</div>';
    }

    if (done) html += feedbackHtml(q, res);

    html += '</div><div class="spacer"></div></main>';

    var last = (state.idx === total - 1);
    var needsCheck = !!CHECK_TYPES[q.type];
    var label = done ? (last ? 'اعرض النتيجة' : 'التالي') : (needsCheck ? 'تحقق من الإجابة' : 'التالي');

    html += '<div class="nav"><div class="nav-in">'
         +  (state.idx > 0 ? '<button class="btn btn-ghost" data-act="prev">السابق</button>' : '')
         +  '<button class="btn btn-primary" data-act="next">' + label + '</button>'
         +  '</div></div>';

    var y = window.scrollY;
    app.innerHTML = html;
    if (keepScroll) {
      var header = app.querySelector('.topbar');
      var hh = header ? header.getBoundingClientRect().height : 0;
      var card = app.querySelector('.qcard');
      var fb = app.querySelector('.fb');
      var cardTop = card ? card.getBoundingClientRect().top + window.scrollY : 0;
      if (card && (card.offsetHeight + hh + 20) <= window.innerHeight) {
        window.scrollTo(0, Math.max(0, cardTop - hh - 8));
      } else if (fb) {
        window.scrollTo(0, Math.max(0, fb.getBoundingClientRect().top + window.scrollY - hh - 10));
      } else {
        window.scrollTo(0, y);
      }
    } else {
      window.scrollTo(0, 0);
    }

    // keep the primary button in sync with the typed answer
    var btn = app.querySelector('[data-act="next"]');
    var input = app.querySelector('.answer-input');
    function sync() {
      if (!btn || !needsCheck || done) return;
      btn.disabled = !hasInput(q);
    }
    if (input) {
      input.addEventListener('input', function () {
        state.answers[state.idx] = input.value;
        sync();
      });
      input.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' && hasInput(q)) { e.preventDefault(); commit(); }
      });
    }
    app.addEventListener('change', sync);
    sync();
  }

  function feedbackHtml(q, r) {
    var full = r.score === 1;
    var partial = !full && r.score > 0;
    var cls = full ? 'ok' : 'bad';
    var head = full ? 'إجابة صح' : (partial ? 'إجابة ناقصة' : 'إجابة غلط');
    var mark = full ? '&#10003;' : (partial ? '&#177;' : '&#10007;');
    var h = '<div class="fb ' + cls + '">';
    h += '<div class="fb-head"><span class="fb-mark">' + mark + '</span><span>' + head + '</span></div>';
    if (q.type === 'match') {
      if (!full) {
        h += '<div class="fb-line">اللي ناقص: <b>' + nl(r.wrongStudent) + '</b></div>';
        h += '<div class="fb-line corr">الصح: <b>' + nl(r.wrongCorrect) + '</b></div>';
      }
    } else {
      h += '<div class="fb-line">إجابتك: <b>' + nl(r.student) + '</b></div>';
      if (!full) h += '<div class="fb-line corr">الصح: <b>' + nl(r.correct) + '</b></div>';
    }
    if (r.note) h += '<div class="fb-note">' + esc(r.note) + '</div>';
    h += '</div>';
    return h;
  }

  function readAnswer() {
    var q = state.qs[state.idx];
    if (!q) return;
    if (q.type === 'fill' || q.type === 'describe') {
      var input = app.querySelector('.answer-input');
      if (input) state.answers[state.idx] = input.value;
    }
    if (q.type === 'match') {
      var out = {};
      var sels = app.querySelectorAll('select[data-item]');
      for (var i = 0; i < sels.length; i++) {
        var it = sels[i].getAttribute('data-item');
        var f = sels[i].getAttribute('data-field');
        if (!out[it]) out[it] = {};
        out[it][f] = sels[i].value;
      }
      state.answers[state.idx] = out;
    }
  }

  function hasInput(q) {
    if (q.type === 'fill' || q.type === 'describe') {
      var input = app.querySelector('.answer-input');
      return !!(input && input.value.trim() !== '');
    }
    if (q.type === 'match') {
      var sels = app.querySelectorAll('select[data-item]');
      if (!sels.length) return false;
      for (var i = 0; i < sels.length; i++) if (!sels[i].value) return false;
      return true;
    }
    return true;
  }

  function isEmptyAnswer(a) {
    if (a == null) return true;
    if (typeof a === 'string') return a.trim() === '';
    if (typeof a === 'object') {
      for (var k in a) if (a[k] && String(a[k]).trim() !== '') return false;
      return true;
    }
    return false;
  }

  function commit() {
    var q = state.qs[state.idx];
    readAnswer();
    if (!hasInput(q)) return;
    state.committed[state.idx] = true;
    renderQuestion(true);
  }

  function onPrimary() {
    var q = state.qs[state.idx];
    if (!state.committed[state.idx] && CHECK_TYPES[q.type]) { commit(); return; }
    next();
  }

  function next() {
    readAnswer();
    if (state.idx === state.qs.length - 1) {
      var blanks = 0;
      for (var i = 0; i < state.qs.length; i++) if (isEmptyAnswer(state.answers[i])) blanks++;
      if (blanks > 0 && !window.confirm('فيه ' + blanks + ' سؤال من غير إجابة. تسلّم كده؟')) return;
      finish();
      return;
    }
    state.idx++;
    renderQuestion();
  }

  function prev() {
    readAnswer();
    if (state.idx > 0) { state.idx--; renderQuestion(); }
  }

  /* ------------------------------ grading ----------------------------- */
  function grade(q, ans) {
    var r = { score: 0, student: '', correct: '', note: q.note || q.explain || '', wrongStudent: '', wrongCorrect: '' };

    if (q.type === 'mcq') {
      var opts = q._options || [];
      var chosen = (typeof ans === 'number' && opts[ans]) ? opts[ans] : null;
      var right = null;
      for (var i = 0; i < opts.length; i++) if (opts[i].ok) { right = opts[i]; break; }
      r.score = (chosen && chosen.ok) ? 1 : 0;
      r.student = chosen ? chosen.text : 'لم تُجب';
      r.correct = right ? right.text : '';
    } else if (q.type === 'truefalse') {
      r.score = (ans === q.answer) ? 1 : 0;
      r.student = (ans === true) ? 'صح' : (ans === false ? 'غلط' : 'لم تُجب');
      r.correct = q.answer ? 'صح' : 'غلط';
    } else if (q.type === 'fill' || q.type === 'describe') {
      var accepted = q.accept || (q.answer != null ? [q.answer] : []);
      var given = typeof ans === 'string' ? ans.trim() : '';
      var ok = false;
      for (var j = 0; j < accepted.length; j++) {
        if (given && normalize(accepted[j]) === normalize(given)) { ok = true; break; }
      }
      r.score = ok ? 1 : 0;
      r.student = given || 'لم تُجب';
      r.correct = accepted[0] || '';
    } else if (q.type === 'match') {
      var fields = q.fields || [];
      var items = q._items || [];
      var totalF = items.length * fields.length;
      var good = 0;
      var stuLines = [], corLines = [], badStu = [], badCor = [];
      items.forEach(function (it, idx) {
        var a = (ans && ans[idx]) || {};
        var sParts = [], cParts = [], bad = false;
        fields.forEach(function (f) {
          var target = (it.answers && it.answers[f.key]) || '';
          var given2 = a[f.key] || '';
          if (given2 && normalize(given2) === normalize(target)) good++;
          else bad = true;
          sParts.push(given2 ? given2 : '—');
          cParts.push(target);
        });
        stuLines.push(it.text + ': ' + sParts.join(' / '));
        corLines.push(it.text + ': ' + cParts.join(' / '));
        if (bad) {
          badStu.push(it.text + ': ' + sParts.join(' / '));
          badCor.push(it.text + ': ' + cParts.join(' / '));
        }
      });
      r.score = totalF ? good / totalF : 0;
      r.student = stuLines.join('\n');
      r.correct = corLines.join('\n');
      r.wrongStudent = badStu.join('\n');
      r.wrongCorrect = badCor.join('\n');
    } else {
      r.student = '—';
      r.correct = '—';
    }
    return r;
  }

  function finish() {
    state.finished = true;
    renderResult();
  }

  function renderResult() {
    var total = state.qs.length;
    var points = 0, fullOk = 0;
    var rows = state.qs.map(function (q, i) {
      var g = grade(q, state.answers[i]);
      points += g.score;
      if (g.score === 1) fullOk++;
      return { q: q, g: g, n: i + 1 };
    });
    var pct = total ? Math.round((points / total) * 100) : 0;

    var msg = pct >= 90 ? 'ممتاز، شغل نضيف.' :
              pct >= 75 ? 'جيد جداً، فاضل شوية مراجعة.' :
              pct >= 60 ? 'جيد، راجع اللي غلط.' :
              pct >= 50 ? 'مقبول، محتاج مراجعة.' :
                          'محتاج تراجع الماتريال تاني.';

    var html = '<div class="wrap">';
    html += '<div class="scorecard">'
         +  '<div class="ring" style="--p:' + pct + '"><div class="ring-inner"><span><b>' + pct + '%</b><small>النتيجة</small></span></div></div>'
         +  '<h2>' + esc(msg) + '</h2>'
         +  '<p>' + esc(state.quiz.title) + '</p>'
         +  '<div class="summary"><span class="s-ok">صح: ' + fullOk + '</span><span class="s-bad">غلط: ' + (total - fullOk) + '</span><span>من ' + total + '</span></div>'
         +  '</div>';

    html += '<div class="review">';
    rows.forEach(function (row) {
      var ok = row.g.score === 1;
      var q = row.q;
      html += '<div class="rrow ' + (ok ? 'ok' : 'bad') + '">'
           +  '<div class="rhead"><span class="rn">' + row.n + '</span>'
           +  '<span class="rq">' + promptHtml(q.q) + '</span>'
           +  '<span class="rmark">' + (ok ? '&#10003;' : '&#10007;') + '</span></div>'
           +  '<div class="rline"><span class="lbl">إجابتك</span> <b>' + nl(row.g.student) + '</b></div>';
      if (!ok) {
        html += '<div class="rline corr"><span class="lbl">الصح</span> <b>' + nl(row.g.correct) + '</b></div>';
      }
      if (row.g.note) html += '<div class="rnote">' + esc(row.g.note) + '</div>';
      html += '</div>';
    });
    html += '</div>';

    html += '<div class="result-actions">'
         +  '<button class="btn btn-primary" data-act="restart">جرّب تاني (ترتيب جديد)</button>'
         +  '<a class="btn btn-ghost" href="#/">كل الاختبارات</a>'
         +  '</div>';
    html += '<p class="foot">مفيش أي إجابات اتخزنت — لو قفلت الصفحة بتبدأ من الأول.</p>';
    html += '</div>';

    app.innerHTML = html;
    document.title = 'النتيجة — ' + (state.quiz.title || 'اختبار');
    window.scrollTo(0, 0);
  }

  /* ------------------------------ events ------------------------------ */
  app.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');
    var q = state.qs[state.idx];

    if (act === 'opt') {
      var i = parseInt(t.getAttribute('data-i'), 10);
      state.answers[state.idx] = i;
      state.committed[state.idx] = true;
      renderQuestion(true);
      return;
    }

    if (act === 'tf') {
      state.answers[state.idx] = (t.getAttribute('data-v') === '1');
      state.committed[state.idx] = true;
      renderQuestion(true);
      return;
    }

    if (act === 'next') { onPrimary(); return; }
    if (act === 'prev') { prev(); return; }
    if (act === 'topback') {
      if (state.idx > 0) prev(); else go('#/');
      return;
    }
    if (act === 'restart') { startQuiz(state.quizId); return; }
  });

  window.addEventListener('hashchange', route);
  route();
})();
