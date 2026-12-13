/**
 * منصة «صوت ولي الأمر» — الخادم المجاني على Google Sheets
 * --------------------------------------------------------
 * طريقة التركيب (مرة واحدة فقط):
 * 1) أنشئ جدول Google Sheets جديداً، ثم من القائمة: الإضافات ← Apps Script.
 * 2) احذف أي كود موجود والصق هذا الملف كاملاً، ثم احفظ.
 * 3) اختر الدالة setup من القائمة العلوية واضغط «تشغيل»، ووافق على الأذونات.
 *    ستُنشأ أوراق: الإعدادات، الطلاب، الاستفتاءات، الردود، المقترحات، القرارات.
 * 4) غيّر «رمز دخول الإدارة» من ورقة الإعدادات (الافتراضي 1234).
 * 5) نشر ← نشر جديد ← النوع: تطبيق ويب ← التنفيذ باسم: أنا ← من يمكنه الوصول: أي شخص ← نشر.
 * 6) انسخ رابط تطبيق الويب (ينتهي بـ /exec) وضعه في ملف index.html في السطر apiUrl.
 * عند تعديل هذا الكود لاحقاً: نشر ← إدارة عمليات النشر ← تعديل ← إصدار جديد.
 */

var SCHEMA = {
  students: { name: 'الطلاب', cols: [['id', 'رقم الهوية'], ['name', 'اسم الطالب'], ['grade', 'الصف'], ['section', 'الفصل'], ['phone', 'جوال ولي الأمر']] },
  surveys: { name: 'الاستفتاءات', cols: [['id', 'المعرف'], ['title', 'العنوان'], ['status', 'الحالة'], ['start', 'البداية'], ['end', 'النهاية'], ['data', 'بيانات']] },
  responses: { name: 'الردود', cols: [['id', 'المعرف'], ['surveyId', 'الاستفتاء'], ['studentId', 'هوية الطالب'], ['grade', 'الصف'], ['section', 'الفصل'], ['phone', 'الجوال'], ['at', 'الوقت'], ['data', 'الإجابات']] },
  suggestions: { name: 'المقترحات', cols: [['id', 'المعرف'], ['at', 'الوقت'], ['category', 'التصنيف'], ['status', 'الحالة'], ['text', 'النص'], ['reply', 'رد الإدارة'], ['studentName', 'الطالب'], ['phone', 'الجوال'], ['data', 'بيانات']] },
  decisions: { name: 'القرارات', cols: [['id', 'المعرف'], ['date', 'التاريخ'], ['title', 'العنوان'], ['body', 'التفاصيل'], ['data', 'بيانات']] }
};
var SETTINGS_SHEET = 'الإعدادات';
var DEFAULT_SETTINGS = [
  ['schoolName', 'اسم المدرسة', 'مدرستي'],
  ['platformName', 'اسم المنصة', 'صوت ولي الأمر'],
  ['city', 'المدينة / إدارة التعليم', ''],
  ['principal', 'اسم قائد المدرسة', ''],
  ['year', 'العام الدراسي', '1448هـ'],
  ['color', 'اللون الأساسي', '#15445a'],
  ['phone', 'هاتف المدرسة', ''],
  ['email', 'بريد المدرسة', ''],
  ['logo', 'رابط الشعار (اختياري)', ''],
  ['adminPin', 'رمز دخول الإدارة', '1234']
];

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


function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var st = ss.getSheetByName(SETTINGS_SHEET) || ss.insertSheet(SETTINGS_SHEET);
  if (st.getLastRow() < 2) {
    st.getRange(1, 1, 1, 3).setValues([['key', 'البند', 'القيمة']]);
    st.getRange(2, 1, DEFAULT_SETTINGS.length, 3).setValues(DEFAULT_SETTINGS);
  }
  st.getRange('A:C').setNumberFormat('@');
  st.setRightToLeft(true);
  Object.keys(SCHEMA).forEach(function (t) {
    var sc = SCHEMA[t], sh = ss.getSheetByName(sc.name) || ss.insertSheet(sc.name);
    sh.getRange(1, 1, 1, sc.cols.length).setValues([sc.cols.map(function (c) { return c[1]; })]).setFontWeight('bold');
    sh.getRange(1, 1, sh.getMaxRows(), sc.cols.length).setNumberFormat('@');
    sh.setFrozenRows(1);
    sh.setRightToLeft(true);
  });
  var s1 = ss.getSheetByName('Sheet1') || ss.getSheetByName('ورقة1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0) ss.deleteSheet(s1);
  return 'تم التجهيز';
}

function readSettings_(ss) {
  var sh = ss.getSheetByName(SETTINGS_SHEET), o = {};
  if (!sh || sh.getLastRow() < 2) return o;
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues().forEach(function (r) { if (r[0]) o[r[0]] = r[2]; });
  return o;
}
function writeSettings_(ss, obj) {
  var sh = ss.getSheetByName(SETTINGS_SHEET), last = sh.getLastRow();
  var rows = last > 1 ? sh.getRange(2, 1, last - 1, 3).getValues() : [];
  Object.keys(obj).forEach(function (k) {
    var v = obj[k] == null ? '' : String(obj[k]), i = -1;
    rows.forEach(function (r, j) { if (r[0] === k) i = j; });
    if (i > -1) rows[i][2] = v; else rows.push([k, k, v]);
  });
  if (rows.length) sh.getRange(2, 1, rows.length, 3).setNumberFormat('@').setValues(rows);
}
function readTable_(ss, t) {
  var sc = SCHEMA[t], sh = ss.getSheetByName(sc.name);
  if (!sh || sh.getLastRow() < 2) return [];
  var vals = sh.getRange(2, 1, sh.getLastRow() - 1, sc.cols.length).getDisplayValues();
  return vals.filter(function (r) { return r.join('') !== ''; }).map(function (r) {
    var o = {};
    sc.cols.forEach(function (c, i) {
      if (c[0] === 'data') { if (r[i]) { try { var x = JSON.parse(r[i]); for (var k in x) o[k] = x[k]; } catch (e) {} } }
      else o[c[0]] = r[i];
    });
    if (t === 'responses' && o.answers == null) o.answers = {};
    return o;
  });
}
function writeTable_(ss, t, rows) {
  var sc = SCHEMA[t], sh = ss.getSheetByName(sc.name);
  var keys = sc.cols.map(function (c) { return c[0]; });
  var out = rows.map(function (o) {
    var extra = {}, hasExtra = false;
    for (var k in o) if (keys.indexOf(k) < 0) { extra[k] = o[k]; hasExtra = true; }
    return keys.map(function (k) {
      if (k === 'data') return hasExtra ? JSON.stringify(t === 'responses' ? { answers: o.answers || {} } : extra) : '';
      return o[k] == null ? '' : String(o[k]);
    });
  });
  var last = sh.getLastRow();
  if (last > 1) sh.getRange(2, 1, last - 1, keys.length).clearContent();
  if (out.length) sh.getRange(2, 1, out.length, keys.length).setNumberFormat('@').setValues(out);
}
function loadDB_(ss) {
  var db = { settings: readSettings_(ss) };
  Object.keys(SCHEMA).forEach(function (t) { db[t] = readTable_(ss, t); });
  (db.surveys || []).forEach(function (s) {
    s.perStudent = s.perStudent === true || s.perStudent === 'true';
    s.anonymous = s.anonymous === true || s.anonymous === 'true';
    s.showResults = s.showResults === true || s.showResults === 'true';
  });
  return db;
}
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function doGet() { return json_({ ok: true, data: 'منصة صوت ولي الأمر تعمل ✓' }); }

function doPost(e) {
  var req, write, lock = LockService.getScriptLock();
  try {
    req = JSON.parse(e.postData.contents);
    write = ['respond', 'suggest', 'adminSave'].indexOf(req.action) > -1;
    if (write) lock.waitLock(25000);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var db = loadDB_(ss);
    var r = PV.run(db, req.action, req);
    (r.dirty || []).forEach(function (t) {
      if (t === 'settings') writeSettings_(ss, db.settings); else writeTable_(ss, t, db[t]);
    });
    return json_({ ok: true, data: r.data });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  } finally {
    if (write) try { lock.releaseLock(); } catch (x) {}
  }
}
