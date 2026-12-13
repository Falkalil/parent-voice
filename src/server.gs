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

/*LOGIC*/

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
