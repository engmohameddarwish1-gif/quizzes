/* =========================================================================
   محرّك الاختبارات — لا يحتاج سيرفر ولا تسجيل دخول ولا يخزّن أي بيانات.
   لإضافة اختبار جديد: ضيف ملف في data/ وضيفه في data/index.js (شوف README).
   ========================================================================= */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var MANIFEST = window.QUIZ_MANIFEST || [];
  var DATA = window.QUIZ_DATA || (window.QUIZ_DATA = {});

  var state = { quizId: null, quiz: null, qs: [], idx: 0, answers: [], finished: false };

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
    out = out.replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627'); // أ إ آ ٱ -> ا
    out = out.replace(/[\u0649\u0626]/g, '\u064A');             // ى ئ -> ي
    out = out.replace(/\u0624/g, '\u0648');                     // ؤ -> و
    out = out.replace(/\u0629/g, '\u0647');                     // ة -> ه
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

  function scrollTop() { window.scrollTo(0, 0); }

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
    s.src = entry.file;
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
    html += '<div class="hero"><h1>اختبارات</h1><p>اختار الاختبار وابدأ. ترتيب الأسئلة والاختيارات بيتغير كل مرة.</p></div>';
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
    scrollTop();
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
  function renderQuestion() {
    var q = state.qs[state.idx];
    var total = state.qs.length;
    var pct = Math.round((state.idx / total) * 100);
    var saved = state.answers[state.idx];

    var html = '';
    html += '<header class="topbar"><div class="topbar-in">'
         +   '<button class="icon-btn" data-act="topback" aria-label="رجوع">&#8594;</button>'
         +   '<div class="tb-title"><span class="tb-name">' + esc(state.quiz.title) + '</span>'
         +   '<span class="tb-sub">سؤال ' + (state.idx + 1) + ' من ' + total + '</span></div>'
         + '</div><div class="progress"><i style="width:' + pct + '%"></i></div></header>';

    html += '<main class="wrap"><div class="qcard">';
    html += '<div class="qmeta"><span class="chip">' + esc(TYPE_LABEL[q.type] || 'سؤال') + '</span>'
         +  (TYPE_HINT[q.type] ? '<span class="qhint">' + esc(TYPE_HINT[q.type]) + '</span>' : '')
         +  '</div>';
    html += '<div class="qtext">' + promptHtml(q.q) + '</div>';

    if (q.type === 'mcq') {
      html += '<div class="opts">';
      (q._options || []).forEach(function (o, i) {
        var sel = (saved === i) ? ' sel' : '';
        html += '<button type="button" class="opt' + sel + '" data-act="opt" data-i="' + i + '" role="radio" aria-checked="' + (saved === i) + '">'
             +  '<span class="mark"></span><span class="txt">' + esc(o.text) + '</span></button>';
      });
      html += '</div>';
    }

    if (q.type === 'truefalse') {
      html += '<div class="tf">'
           +  '<button type="button" class="tf-btn' + (saved === true ? ' sel' : '') + '" data-act="tf" data-v="1"><span class="ico">&#10003;</span>صح</button>'
           +  '<button type="button" class="tf-btn' + (saved === false ? ' sel' : '') + '" data-act="tf" data-v="0"><span class="ico">&#10007;</span>غلط</button>'
           +  '</div>';
    }

    if (q.type === 'fill' || q.type === 'describe') {
      if (q.type === 'describe' && (q.desc || q.description)) {
        html += '<div class="desc"><span class="lbl">الوصف</span>' + esc(q.desc || q.description) + '</div>';
      }
      html += '<input class="answer-input" data-act="text" type="text" inputmode="text" autocomplete="off" autocapitalize="off" spellcheck="false" '
           +  'placeholder="اكتب الإجابة هنا" value="' + esc(typeof saved === 'string' ? saved : '') + '">';
      if (q.hint) html += '<p class="hintline">تلميح: ' + esc(q.hint) + '</p>';
    }

    if (q.type === 'match') {
      html += '<div class="mitems">';
      (q._items || []).forEach(function (it, i) {
        var a = (saved && saved[i]) || {};
        html += '<div class="mitem"><div class="mterm">' + esc(it.text) + '</div><div class="mfields">';
        (q.fields || []).forEach(function (f) {
          html += '<label class="mfield"><span>' + esc(f.label) + '</span><select data-act="sel" data-item="' + i + '" data-field="' + esc(f.key) + '">'
               +  '<option value="">— اختر —</option>';
          (f.options || []).forEach(function (op) {
            html += '<option value="' + esc(op) + '"' + (a[f.key] === op ? ' selected' : '') + '>' + esc(op) + '</option>';
          });
          html += '</select></label>';
        });
        html += '</div></div>';
      });
      html += '</div>';
    }

    html += '</div><div class="spacer"></div></main>';

    var last = (state.idx === total - 1);
    html += '<div class="nav"><div class="nav-in">'
         +  (state.idx > 0 ? '<button class="btn btn-ghost" data-act="prev">السابق</button>' : '')
         +  '<button class="btn btn-primary" data-act="next">' + (last ? 'اعرض النتيجة' : 'التالي') + '</button>'
         +  '</div></div>';

    app.innerHTML = html;
    scrollTop();

    var input = app.querySelector('.answer-input');
    if (input) {
      input.addEventListener('input', function () { state.answers[state.idx] = input.value; });
    }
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

  function isEmptyAnswer(a) {
    if (a == null) return true;
    if (typeof a === 'string') return a.trim() === '';
    if (typeof a === 'object') {
      for (var k in a) if (a[k] && String(a[k]).trim() !== '') return false;
      return true;
    }
    return false;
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
    var r = { score: 0, student: '', correct: '', note: q.note || q.explain || '' };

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
      var stuLines = [], corLines = [];
      items.forEach(function (it, idx) {
        var a = (ans && ans[idx]) || {};
        var sParts = [], cParts = [];
        fields.forEach(function (f) {
          var target = (it.answers && it.answers[f.key]) || '';
          var given2 = a[f.key] || '';
          if (given2 && normalize(given2) === normalize(target)) good++;
          sParts.push(given2 ? given2 : '—');
          cParts.push(target);
        });
        stuLines.push(it.text + ': ' + sParts.join(' / '));
        corLines.push(it.text + ': ' + cParts.join(' / '));
      });
      r.score = totalF ? good / totalF : 0;
      r.student = stuLines.join('\n');
      r.correct = corLines.join('\n');
      if (r.score > 0 && r.score < 1) r.note = (r.note ? r.note + ' — ' : '') + 'إجابة ناقصة: ' + good + ' من ' + totalF;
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
           +  '<div class="rline"><span class="lbl">إجابتك</span> <b>' + esc(row.g.student).replace(/\n/g, '<br>') + '</b></div>';
      if (!ok) {
        html += '<div class="rline corr"><span class="lbl">الصح</span> <b>' + esc(row.g.correct).replace(/\n/g, '<br>') + '</b></div>';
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
    scrollTop();
  }

  /* ------------------------------ events ------------------------------ */
  app.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!t) return;
    var act = t.getAttribute('data-act');

    if (act === 'opt') {
      var i = parseInt(t.getAttribute('data-i'), 10);
      state.answers[state.idx] = i;
      var all = app.querySelectorAll('.opt');
      for (var k = 0; k < all.length; k++) {
        all[k].classList.remove('sel');
        all[k].setAttribute('aria-checked', 'false');
      }
      t.classList.add('sel');
      t.setAttribute('aria-checked', 'true');
      return;
    }

    if (act === 'tf') {
      state.answers[state.idx] = (t.getAttribute('data-v') === '1');
      var tfs = app.querySelectorAll('.tf-btn');
      for (var m = 0; m < tfs.length; m++) tfs[m].classList.remove('sel');
      t.classList.add('sel');
      return;
    }

    if (act === 'next') { next(); return; }
    if (act === 'prev') { prev(); return; }
    if (act === 'topback') {
      if (state.idx > 0) prev(); else go('#/');
      return;
    }
    if (act === 'restart') { startQuiz(state.quizId); return; }
  });

  app.addEventListener('change', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'SELECT' || !t.getAttribute('data-item')) return;
    readAnswer();
  });

  window.addEventListener('hashchange', route);
  route();
})();
