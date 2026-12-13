// ===== منطق المنصة المشترك: يعمل في المتصفح (وضع التجربة) وفي Google Apps Script =====
var PV = (function () {
  function digits(v) {
    return String(v == null ? '' : v)
      .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); })
      .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
      .replace(/\D/g, '');
  }
  function normPhone(v) {
    var d = digits(v);
    if (d.indexOf('00966') === 0) d = d.slice(5);
    else if (d.indexOf('966') === 0 && d.length >= 12) d = d.slice(3);
    d = d.replace(/^0+/, '');
    return d.slice(-9);
  }
  function today() {
    var t = new Date();
    t = new Date(t.getTime() + (180 + t.getTimezoneOffset()) * 60000); // توقيت مكة
    return t.toISOString().slice(0, 10);
  }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function err(m) { throw new Error(m); }

  function family(db, key) {
    var k = digits(key);
    if (k.length < 6) return null;
    var list = db.students || [];
    var hit = list.filter(function (s) { return digits(s.id) === k; });
    if (!hit.length && /^[12]\d{9}$/.test(k)) return null;
    var phone = hit.length ? normPhone(hit[0].phone) : normPhone(k);
    var fam = phone && phone.length === 9 ? list.filter(function (s) { return normPhone(s.phone) === phone; }) : [];
    if (!fam.length) fam = hit;
    if (!fam.length) return null;
    return { phone: phone && phone.length === 9 ? phone : 'id:' + k, students: fam };
  }
  function isActive(s) {
    var t = today();
    return s.status === 'active' && (!s.start || t >= s.start) && (!s.end || t <= s.end);
  }
  function eligible(s, st) {
    return !s.grades || !s.grades.length || s.grades.indexOf(String(st.grade)) > -1;
  }
  function pubSettings(db) {
    var s = db.settings || {}, o = {};
    for (var k in s) if (k !== 'adminPin') o[k] = s[k];
    return o;
  }
  function pubSurvey(s) {
    return { id: s.id, title: s.title, desc: s.desc || '', questions: s.questions || [], perStudent: !!s.perStudent,
      anonymous: !!s.anonymous, showResults: !!s.showResults, start: s.start || '', end: s.end || '', status: s.status, grades: s.grades || [] };
  }
  function aggregate(db, s, withTexts) {
    var rs = (db.responses || []).filter(function (r) { return r.surveyId === s.id; });
    var q = {};
    (s.questions || []).forEach(function (qq) {
      var a = { n: 0, counts: {}, sum: 0, texts: [] };
      if (qq.type === 'yesno') a.counts = { 'نعم': 0, 'لا': 0 };
      else if (qq.type === 'rating') a.counts = { '5': 0, '4': 0, '3': 0, '2': 0, '1': 0 };
      else (qq.options || []).forEach(function (o) { a.counts[o] = 0; });
      rs.forEach(function (r) {
        var v = (r.answers || {})[qq.id];
        if (v == null || v === '' || (Array.isArray(v) && !v.length)) return;
        a.n++;
        if (qq.type === 'text') { if (withTexts) a.texts.push({ v: v, grade: r.grade, at: r.at }); return; }
        if (qq.type === 'rating') a.sum += Number(v);
        (Array.isArray(v) ? v : [v]).forEach(function (x) { a.counts[x] = (a.counts[x] || 0) + 1; });
      });
      if (qq.type === 'rating') a.avg = a.n ? a.sum / a.n : 0;
      q[qq.id] = a;
    });
    return { total: rs.length, q: q };
  }
  function maskPhone(p) { return /^\d{9}$/.test(p) ? '05' + p.slice(1, 2) + '•••••' + p.slice(-2) : ''; }

  function parentView(db, fam) {
    var ids = fam.students.map(function (s) { return String(s.id); });
    var mine = (db.responses || []).filter(function (r) { return r.phone === fam.phone || ids.indexOf(String(r.studentId)) > -1; });
    var surveys = [];
    (db.surveys || []).forEach(function (s) {
      if (s.status === 'draft') return;
      var els = fam.students.filter(function (st) { return eligible(s, st); });
      if (!els.length) return;
      var done = mine.filter(function (r) { return r.surveyId === s.id; });
      var it = pubSurvey(s);
      it.active = isActive(s);
      it.eligible = els.map(function (st) { return { id: String(st.id), name: st.name, grade: st.grade, section: st.section }; });
      it.doneIds = done.map(function (r) { return String(r.studentId); });
      it.done = s.perStudent ? els.every(function (st) { return it.doneIds.indexOf(String(st.id)) > -1; }) : done.length > 0;
      if (s.showResults && (it.done || s.status === 'closed')) it.results = aggregate(db, s, false);
      if (it.active || it.done || it.results) surveys.push(it);
    });
    var sugg = (db.suggestions || []).filter(function (x) { return x.phone === fam.phone; }).map(function (x) {
      return { id: x.id, at: x.at, category: x.category, text: x.text, status: x.status, reply: x.reply || '' };
    }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return {
      phone: maskPhone(fam.phone),
      students: fam.students.map(function (s) { return { id: String(s.id), name: s.name, grade: s.grade, section: s.section }; }),
      surveys: surveys, suggestions: sugg, settings: pubSettings(db)
    };
  }
  function checkPin(db, p) {
    if (!String(p.pin || '') || String(p.pin) !== String((db.settings || {}).adminPin || '')) err('رمز دخول الإدارة غير صحيح');
  }
  function needFamily(db, p) {
    var f = family(db, p.key);
    if (!f) err('لم نجد هذا الرقم في سجلات المدرسة. أدخل رقم الجوال المسجل لدى المدرسة أو رقم هوية الطالب.');
    return f;
  }

  var actions = {
    publicInfo: function (db) {
      var phones = {};
      (db.responses || []).forEach(function (r) { phones[r.phone] = 1; });
      return { data: {
        settings: pubSettings(db),
        decisions: (db.decisions || []).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 6),
        stats: {
          responses: (db.responses || []).length,
          families: Object.keys(phones).length,
          surveys: (db.surveys || []).filter(function (s) { return s.status !== 'draft'; }).length,
          done: (db.suggestions || []).filter(function (s) { return s.status === 'done'; }).length
        }
      } };
    },
    parentLogin: function (db, p) { return { data: parentView(db, needFamily(db, p)) }; },
    respond: function (db, p) {
      var f = needFamily(db, p);
      var s = (db.surveys || []).filter(function (x) { return x.id === p.surveyId; })[0];
      if (!s || !isActive(s)) err('هذا الاستفتاء غير متاح حالياً');
      var st = s.perStudent
        ? f.students.filter(function (x) { return String(x.id) === String(p.studentId) && eligible(s, x); })[0]
        : f.students.filter(function (x) { return eligible(s, x); })[0];
      if (!st) err('هذا الاستفتاء غير موجّه لصف ابنك');
      var dup = (db.responses || []).some(function (r) {
        return r.surveyId === s.id && (s.perStudent ? String(r.studentId) === String(st.id) : r.phone === f.phone);
      });
      if (dup) err('سبق لك المشاركة في هذا الاستفتاء، شكراً لك');
      var ans = {}, a = p.answers || {};
      (s.questions || []).forEach(function (q) {
        var v = a[q.id];
        if (q.type === 'text') v = String(v || '').slice(0, 1000).trim();
        if (q.required && (v == null || v === '' || (Array.isArray(v) && !v.length))) err('أكمل الإجابة على: ' + q.text);
        if (v != null && v !== '') ans[q.id] = v;
      });
      db.responses = db.responses || [];
      db.responses.push({ id: uid(), surveyId: s.id, studentId: String(st.id), grade: st.grade, section: st.section,
        phone: f.phone, at: new Date().toISOString(), answers: ans });
      return { data: parentView(db, f), dirty: ['responses'] };
    },
    suggest: function (db, p) {
      var f = needFamily(db, p);
      var t = String(p.text || '').trim();
      if (t.length < 5) err('اكتب مقترحك بشكل أوضح');
      db.suggestions = db.suggestions || [];
      db.suggestions.push({ id: uid(), at: new Date().toISOString(), category: String(p.category || 'عام').slice(0, 40),
        text: t.slice(0, 1500), status: 'new', reply: '', phone: f.phone,
        studentName: p.anonymous ? '' : f.students.map(function (s) { return s.name; }).join('، '), anonymous: !!p.anonymous });
      return { data: parentView(db, f), dirty: ['suggestions'] };
    },
    adminLogin: function (db, p) { checkPin(db, p); return { data: db }; },
    adminSave: function (db, p) {
      checkPin(db, p);
      var t = p.table;
      if (['students', 'surveys', 'responses', 'suggestions', 'decisions', 'settings'].indexOf(t) < 0) err('جدول غير معروف');
      if (t === 'settings') {
        var cur = db.settings || {}, nx = p.rows || {};
        for (var k in nx) cur[k] = nx[k];
        db.settings = cur;
      } else db[t] = p.rows || [];
      return { data: true, dirty: [t] };
    }
  };
  function run(db, action, payload) {
    if (!actions[action]) err('عملية غير معروفة');
    return actions[action](db, payload || {});
  }
  return { run: run, aggregate: aggregate, isActive: isActive, eligible: eligible, normPhone: normPhone,
    digits: digits, uid: uid, today: today };
})();
