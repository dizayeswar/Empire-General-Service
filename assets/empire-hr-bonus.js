/* HR Bonus tab — 2026-12-06.
 * Line managers ask for a bonus for their own employees (HR staff: for anyone). The director approves,
 * rejects, or changes the amount and approves; the director's decision is final.
 * Server: empire-api listHrBonus / addHrBonus / decideHrBonus / cancelHrBonus (table hr_bonus_requests).
 * 2026-12-20: three folders. Active = waiting + approved not paid; Done (paid) = HR/admin pressed Mark as done
 * (doneHrBonus, Move back undoes it); Rejected = rejected + taken back (goes there by itself).
 *
 * The HR-F-06 files (hr-leave.html, empire-hr.css, empire-hr-leave.js) are locked, so this file adds its own
 * menu button and page at run time and does not change them. It is loaded by empire-company-hr.js.
 * It only reads the page's helpers (hrIsLine_, hrIsDirector_, hrIsHrStaff_, hrToken_, fetchJSONRetry). */
(function () {
  'use strict';

  var PANE_ID = 'bonus';
  var BTN_ID = 'tabBtnBonus';
  var _b = { loaded: false, loading: false, data: null, filter: '', open: '', search: '', act: '', busy: false, msg: '', msgOk: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fn(name) { return typeof window[name] === 'function' ? window[name] : null; }
  function role(name) { var f = fn(name); try { return f ? !!f() : false; } catch (e) { return false; } }
  function token() { var f = fn('hrToken_'); return f ? f() : ''; }
  function canSee() {
    if (!token()) return false;
    return role('hrIsHrStaff_') || role('hrIsLine_') || role('hrIsDirector_');
  }

  function money(n, cur) {
    if (n == null || n === '') return '—';
    var v = Number(n);
    if (!isFinite(v)) return '—';
    var s = v.toLocaleString('en-US', { maximumFractionDigits: cur === 'IQD' ? 0 : 2 });
    return cur === 'USD' ? '$' + s : s + ' IQD';
  }
  function niceDate(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso).slice(0, 10);
    if (lang() !== 'en') return d.getDate() + '/' + (d.getMonth() + 1) + '/' + d.getFullYear();
    var m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()];
    return d.getDate() + ' ' + m + ' ' + d.getFullYear();
  }
  /* "250000" → "250,000" while typing. Keeps up to 2 decimals for USD. */
  function groupDigits(raw, cur) {
    var s = String(raw || '').replace(/[^\d.]/g, '');
    var parts = s.split('.');
    var whole = parts[0].replace(/^0+(?=\d)/, '');
    var out = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    if (cur === 'USD' && parts.length > 1) out += '.' + parts.slice(1).join('').slice(0, 2);
    return out;
  }
  function plain(raw) { return String(raw || '').replace(/,/g, '').trim(); }

  /* ---------- languages (2026-12-06) ----------
   * Follows the HR page's own language setting (Settings → English / العربية / کوردی), via hrFieldLang().
   * That setting is for the phone menu; HR staff on the computer stay in English, like the rest of the page.
   * Words match the leave page: director = بەڕێوەبەر / المدير, line manager = بەڕێوەبەری ڕاستەوخۆ / المدير المباشر. */
  var STR = {
    en: {
      bonus: 'Bonus',
      delete: 'Delete',
      cfDelete: 'Delete bonus request {no} for {name}? This cannot be undone.',
      deletedMsg: 'Bonus request deleted.',
      folderActive: 'Active ({n})',
      folderDone: 'Done – paid ({n})',
      folderRejected: 'Rejected ({n})',
      markDone: 'Mark as done (paid)',
      cfMarkDone: 'Mark the bonus of {amount} for {name} as done (paid)? It moves to the Done folder.',
      doneMsg: 'Moved to the Done folder.',
      moveBack: 'Move back',
      cfMoveBack: 'Move {name} back to Active (not paid yet)?',
      movedBackMsg: 'Moved back to Active.',
      doneBy: 'Done by {name}',
      st_done: 'Done (paid)',
      tileToPay: 'Approved, not paid',
      tileTotalToPay: 'Total to pay',
      tileDone: 'Done (paid)',
      tileTotalPaid: 'Total paid',
      tileBack: 'Taken back',
      helpActive: 'Active = waiting for the director, and approved but not paid yet. When HR has paid a bonus, press Mark as done and it moves to the Done folder.',
      keyWait: 'Waiting for director',
      keyOk: 'Approved',
      keyChanged: 'Approved, amount changed',
      keyNo: 'Rejected',
      keyBack: 'Taken back',
      tileWait: 'Waiting',
      tileOk: 'Approved',
      tileNo: 'Rejected',
      tileTotal: 'Total approved',
      loading: 'Loading…',
      loadFail: 'Could not load bonus requests.',
      tryAgain: 'Try again',
      helpDirector: 'Bonus requests from the line managers and HR. Approve, reject, or change the amount and approve. Your decision is final.',
      helpAsk: 'Tap an employee, type the bonus amount, and send it to the director. The director approves, rejects, or changes the amount.',
      askTitleHr: 'Ask for a bonus',
      myEmployees: 'My employees',
      noPeopleHr: 'No employees on the list.',
      noPeopleLine: 'No employees are assigned to you.',
      searchPh: 'Search name or code',
      noMatch: 'No employee matches.',
      amountPh: 'Amount',
      reasonPh: 'Reason (optional)',
      sending: 'Sending…',
      sendDirector: 'Send to director',
      cancel: 'Cancel',
      waitingN: 'Waiting ({n})',
      approvedTab: 'Approved',
      rejectedTab: 'Rejected',
      all: 'All',
      requestsTitle: 'Bonus requests',
      myRequestsTitle: 'My bonus requests',
      totalApproved: 'Total approved:',
      noRequests: 'No requests here.',
      st_pending_director: 'Waiting for director',
      st_approved: 'Approved',
      st_rejected: 'Rejected',
      st_cancelled: 'Taken back',
      st_changed: 'Approved — amount changed',
      reason: 'Reason:',
      askedBy: 'Asked by {name}',
      hrTag: '(HR)',
      approvedBy: 'Approved by {name}',
      rejectedBy: 'Rejected by {name}',
      director: 'director',
      directorNote: 'Director:',
      takeBack: 'Take back request',
      notePh: 'Note (optional)',
      approveNew: 'Approve new amount',
      back: 'Back',
      whyPh: 'Why? (optional)',
      rejectGo: 'Reject request',
      approve: 'Approve',
      change: 'Change amount',
      reject: 'Reject',
      typeAmount: 'Type the bonus amount.',
      typeNew: 'Type the new amount.',
      cfSend: 'Send a bonus request of {amount} for {name} to the director?',
      thisEmployee: 'this employee',
      sent: 'Sent to the director.',
      cfTakeBack: 'Take back this bonus request?',
      takenBack: 'Request taken back.',
      cfApprove: 'Approve {amount} for {name}?',
      approvedMsg: 'Approved.',
      cfApproveNew: 'Approve {amount} for {name} (asked {asked})?',
      approvedNewMsg: 'Approved with the new amount.',
      cfReject: 'Reject the bonus for {name}?',
      rejectedMsg: 'Rejected.',
      pageLoading: 'The page is still loading. Try again.',
      wrong: 'Something went wrong.',
      notOnList: 'Your login is not on the Employees list, so your employees cannot be shown.'
    },
    ckb: {
      bonus: 'پاداشت',
      delete: 'سڕینەوە',
      cfDelete: 'داواکاری پاداشتی {no} بۆ {name} بسڕدرێتەوە؟ ناگەڕێتەوە.',
      deletedMsg: 'داواکاری پاداشت سڕایەوە.',
      folderActive: 'چالاک ({n})',
      folderDone: 'تەواوبوو – دراوە ({n})',
      folderRejected: 'ڕەتکراوە ({n})',
      markDone: 'وەک تەواوبوو دیاری بکە (دراوە)',
      cfMarkDone: 'پاداشتی {amount} بۆ {name} وەک تەواوبوو (دراوە) دیاری بکرێت؟ دەچێتە بەشی تەواوبوو.',
      doneMsg: 'چوو بۆ بەشی تەواوبوو.',
      moveBack: 'بیگەڕێنەوە',
      cfMoveBack: '{name} بگەڕێندرێتەوە بۆ چالاک (هێشتا نەدراوە)؟',
      movedBackMsg: 'گەڕێندرایەوە بۆ چالاک.',
      doneBy: 'تەواوکرا لەلایەن {name}',
      st_done: 'تەواوبوو (دراوە)',
      tileToPay: 'پەسەندکراو، نەدراوە',
      tileTotalToPay: 'کۆی ماوە بۆ پێدان',
      tileDone: 'تەواوبوو (دراوە)',
      tileTotalPaid: 'کۆی دراو',
      tileBack: 'گەڕێندراوە',
      helpActive: 'چالاک = چاوەڕوانی بەڕێوەبەر، یان پەسەندکراو بەڵام هێشتا نەدراوە. کاتێک سەرچاوە مرۆییەکان پاداشتەکەیان دا، کرتە لە «وەک تەواوبوو دیاری بکە» بکە و دەچێتە بەشی تەواوبوو.',
      err_already_done: 'ئەم پاداشتە پێشتر وەک تەواوبوو دیاریکراوە.',
      err_not_approved: 'تەنها پاداشتی پەسەندکراو دەتوانرێت وەک تەواوبوو دیاری بکرێت.',
      err_not_done: 'ئەم پاداشتە لە بەشی تەواوبوودا نییە.',
      keyWait: 'چاوەڕوانی بەڕێوەبەر',
      keyOk: 'پەسەندکرا',
      keyChanged: 'پەسەندکرا، بڕ گۆڕدرا',
      keyNo: 'ڕەتکرایەوە',
      keyBack: 'گەڕێندرایەوە',
      tileWait: 'چاوەڕوان',
      tileOk: 'پەسەندکراو',
      tileNo: 'ڕەتکراوە',
      tileTotal: 'کۆی پەسەندکراو',
      loading: 'چاوەڕێ بکە…',
      loadFail: 'داواکارییەکانی پاداشت نەهێنران.',
      tryAgain: 'دووبارە هەوڵبدەرەوە',
      helpDirector: 'داواکاری پاداشت لە بەڕێوەبەرانی ڕاستەوخۆ و سەرچاوە مرۆییەکانەوە. پەسەندی بکە، ڕەتی بکەرەوە، یان بڕەکە بگۆڕە و پەسەندی بکە. بڕیارەکەت کۆتاییە.',
      helpAsk: 'کرتە لە کارمەندێک بکە، بڕی پاداشتەکە بنووسە و بینێرە بۆ بەڕێوەبەر. بەڕێوەبەر پەسەندی دەکات، ڕەتی دەکاتەوە، یان بڕەکە دەگۆڕێت.',
      askTitleHr: 'داوای پاداشت بکە',
      myEmployees: 'کارمەندەکانم',
      noPeopleHr: 'هیچ کارمەندێک لە لیستەکەدا نییە.',
      noPeopleLine: 'هیچ کارمەندێک بۆ تۆ دیاری نەکراوە.',
      searchPh: 'گەڕان بە ناو یان کۆد',
      noMatch: 'هیچ کارمەندێک نەدۆزرایەوە.',
      amountPh: 'بڕ',
      reasonPh: 'هۆکار (ئارەزوومەندانە)',
      sending: 'دەنێردرێت…',
      sendDirector: 'بینێرە بۆ بەڕێوەبەر',
      cancel: 'پاشگەزبوونەوە',
      waitingN: 'چاوەڕوان ({n})',
      approvedTab: 'پەسەندکراو',
      rejectedTab: 'ڕەتکراوە',
      all: 'هەموو',
      requestsTitle: 'داواکارییەکانی پاداشت',
      myRequestsTitle: 'داواکارییەکانی پاداشتی من',
      totalApproved: 'کۆی پەسەندکراو:',
      noRequests: 'هیچ داواکارییەک نییە.',
      st_pending_director: 'چاوەڕوانی بەڕێوەبەر',
      st_approved: 'پەسەندکرا',
      st_rejected: 'ڕەتکرایەوە',
      st_cancelled: 'گەڕێندرایەوە',
      st_changed: 'پەسەندکرا — بڕەکە گۆڕدرا',
      reason: 'هۆکار:',
      askedBy: 'داواکراوە لەلایەن {name}',
      hrTag: '(HR)',
      approvedBy: 'پەسەندکرا لەلایەن {name}',
      rejectedBy: 'ڕەتکرایەوە لەلایەن {name}',
      director: 'بەڕێوەبەر',
      directorNote: 'بەڕێوەبەر:',
      takeBack: 'داواکارییەکە بگەڕێنەوە',
      notePh: 'تێبینی (ئارەزوومەندانە)',
      approveNew: 'بڕە نوێیەکە پەسەند بکە',
      back: 'گەڕانەوە',
      whyPh: 'بۆچی؟ (ئارەزوومەندانە)',
      rejectGo: 'داواکارییەکە ڕەت بکەرەوە',
      approve: 'پەسەند بکە',
      change: 'گۆڕینی بڕ',
      reject: 'ڕەت بکەرەوە',
      typeAmount: 'بڕی پاداشتەکە بنووسە.',
      typeNew: 'بڕە نوێیەکە بنووسە.',
      cfSend: 'داواکاری پاداشتی {amount} بۆ {name} بنێردرێت بۆ بەڕێوەبەر؟',
      thisEmployee: 'ئەم کارمەندە',
      sent: 'نێردرا بۆ بەڕێوەبەر.',
      cfTakeBack: 'ئەم داواکارییەی پاداشت بگەڕێندرێتەوە؟',
      takenBack: 'داواکارییەکە گەڕێندرایەوە.',
      cfApprove: '{amount} بۆ {name} پەسەند بکرێت؟',
      approvedMsg: 'پەسەندکرا.',
      cfApproveNew: '{amount} بۆ {name} پەسەند بکرێت؟ (داواکراو: {asked})',
      approvedNewMsg: 'بە بڕە نوێیەکە پەسەندکرا.',
      cfReject: 'پاداشتی {name} ڕەت بکرێتەوە؟',
      rejectedMsg: 'ڕەتکرایەوە.',
      pageLoading: 'پەڕەکە هێشتا دەکرێتەوە. دووبارە هەوڵبدەرەوە.',
      wrong: 'هەڵەیەک ڕوویدا.',
      notOnList: 'ناوی چوونەژوورەوەکەت لە لیستی کارمەنداندا نییە، بۆیە کارمەندەکانت پیشان نادرێن.',
      err_not_allowed: 'ڕێگەت پێنەدراوە ئەمە بکەیت.',
      err_bad_amount: 'بڕێکی سەرووی 0 بنووسە.',
      err_bad_currency: 'IQD یان USD هەڵبژێرە.',
      err_missing_employee: 'کارمەندێک هەڵبژێرە.',
      err_not_found: 'ئەم داواکارییەی پاداشت نەدۆزرایەوە.',
      err_bad_status: 'پێشتر بڕیار لەسەر ئەم داواکارییە دراوە.'
    },
    ar: {
      bonus: 'المكافأة',
      delete: 'حذف',
      cfDelete: 'حذف طلب المكافأة {no} لـ {name}؟ لا يمكن التراجع عن ذلك.',
      deletedMsg: 'تم حذف طلب المكافأة.',
      folderActive: 'النشطة ({n})',
      folderDone: 'منتهية – مدفوعة ({n})',
      folderRejected: 'المرفوضة ({n})',
      markDone: 'تحديد كمنتهية (مدفوعة)',
      cfMarkDone: 'تحديد مكافأة {amount} لـ {name} كمنتهية (مدفوعة)؟ ستنتقل إلى مجلد المنتهية.',
      doneMsg: 'نُقلت إلى مجلد المنتهية.',
      moveBack: 'إرجاع',
      cfMoveBack: 'إرجاع {name} إلى النشطة (لم تُدفع بعد)؟',
      movedBackMsg: 'أُرجعت إلى النشطة.',
      doneBy: 'أنهاها {name}',
      st_done: 'منتهية (مدفوعة)',
      tileToPay: 'موافق عليها، لم تُدفع',
      tileTotalToPay: 'مجموع المتبقي للدفع',
      tileDone: 'منتهية (مدفوعة)',
      tileTotalPaid: 'مجموع المدفوع',
      tileBack: 'تم السحب',
      helpActive: 'النشطة = بانتظار المدير، أو موافق عليها ولم تُدفع بعد. عندما تدفع الموارد البشرية المكافأة، اضغط «تحديد كمنتهية» فتنتقل إلى مجلد المنتهية.',
      err_already_done: 'هذه المكافأة محددة كمنتهية مسبقًا.',
      err_not_approved: 'يمكن تحديد المكافأة الموافق عليها فقط كمنتهية.',
      err_not_done: 'هذه المكافأة ليست في مجلد المنتهية.',
      keyWait: 'بانتظار المدير',
      keyOk: 'تمت الموافقة',
      keyChanged: 'تمت الموافقة، تغيّر المبلغ',
      keyNo: 'مرفوض',
      keyBack: 'تم السحب',
      tileWait: 'بالانتظار',
      tileOk: 'تمت الموافقة',
      tileNo: 'مرفوض',
      tileTotal: 'مجموع الموافق عليه',
      loading: 'جارٍ التحميل…',
      loadFail: 'تعذّر تحميل طلبات المكافأة.',
      tryAgain: 'حاول مرة أخرى',
      helpDirector: 'طلبات المكافأة من المدراء المباشرين والموارد البشرية. وافق، أو ارفض، أو غيّر المبلغ ثم وافق. قرارك نهائي.',
      helpAsk: 'اضغط على موظف، واكتب مبلغ المكافأة، وأرسلها إلى المدير. المدير يوافق أو يرفض أو يغيّر المبلغ.',
      askTitleHr: 'طلب مكافأة',
      myEmployees: 'موظفيني',
      noPeopleHr: 'لا يوجد موظفون في القائمة.',
      noPeopleLine: 'لا يوجد موظفون معيّنون لك.',
      searchPh: 'ابحث بالاسم أو الرمز',
      noMatch: 'لا يوجد موظف مطابق.',
      amountPh: 'المبلغ',
      reasonPh: 'السبب (اختياري)',
      sending: 'جارٍ الإرسال…',
      sendDirector: 'أرسل إلى المدير',
      cancel: 'إلغاء',
      waitingN: 'بالانتظار ({n})',
      approvedTab: 'تمت الموافقة',
      rejectedTab: 'مرفوض',
      all: 'الكل',
      requestsTitle: 'طلبات المكافأة',
      myRequestsTitle: 'طلبات المكافأة الخاصة بي',
      totalApproved: 'مجموع الموافق عليه:',
      noRequests: 'لا توجد طلبات هنا.',
      st_pending_director: 'بانتظار المدير',
      st_approved: 'تمت الموافقة',
      st_rejected: 'مرفوض',
      st_cancelled: 'تم السحب',
      st_changed: 'تمت الموافقة — تغيّر المبلغ',
      reason: 'السبب:',
      askedBy: 'طلبه {name}',
      hrTag: '(الموارد البشرية)',
      approvedBy: 'وافق عليه {name}',
      rejectedBy: 'رفضه {name}',
      director: 'المدير',
      directorNote: 'المدير:',
      takeBack: 'سحب الطلب',
      notePh: 'ملاحظة (اختياري)',
      approveNew: 'وافق على المبلغ الجديد',
      back: 'رجوع',
      whyPh: 'لماذا؟ (اختياري)',
      rejectGo: 'ارفض الطلب',
      approve: 'موافقة',
      change: 'تغيير المبلغ',
      reject: 'رفض',
      typeAmount: 'اكتب مبلغ المكافأة.',
      typeNew: 'اكتب المبلغ الجديد.',
      cfSend: 'إرسال طلب مكافأة بمبلغ {amount} لـ {name} إلى المدير؟',
      thisEmployee: 'هذا الموظف',
      sent: 'تم الإرسال إلى المدير.',
      cfTakeBack: 'سحب طلب المكافأة هذا؟',
      takenBack: 'تم سحب الطلب.',
      cfApprove: 'الموافقة على {amount} لـ {name}؟',
      approvedMsg: 'تمت الموافقة.',
      cfApproveNew: 'الموافقة على {amount} لـ {name}؟ (المطلوب: {asked})',
      approvedNewMsg: 'تمت الموافقة بالمبلغ الجديد.',
      cfReject: 'رفض مكافأة {name}؟',
      rejectedMsg: 'تم الرفض.',
      pageLoading: 'الصفحة ما زالت تُحمَّل. حاول مرة أخرى.',
      wrong: 'حدث خطأ ما.',
      notOnList: 'حسابك غير موجود في قائمة الموظفين، لذلك لا يمكن عرض موظفيك.',
      err_not_allowed: 'غير مسموح لك بهذا.',
      err_bad_amount: 'اكتب مبلغًا أكبر من 0.',
      err_bad_currency: 'اختر IQD أو USD.',
      err_missing_employee: 'اختر موظفًا.',
      err_not_found: 'لم يتم العثور على طلب المكافأة هذا.',
      err_bad_status: 'تم البت في هذا الطلب مسبقًا.'
    }
  };

  function lang() {
    var f = fn('hrFieldLang');
    var l = '';
    try { l = f ? String(f() || '') : ''; } catch (e) {}
    return STR[l] ? l : 'en';
  }

  /* T(key, {name: …}, fallback). English server messages are kept when there is no translation for that error. */
  function T(key, params, fallback) {
    var l = lang();
    var s = STR[l][key];
    if (s == null) s = l === 'en' && fallback != null ? fallback : STR.en[key];
    if (s == null) s = fallback != null ? fallback : key;
    if (params) {
      s = String(s).replace(/\{(\w+)\}/g, function (m, k) { return params[k] != null ? String(params[k]) : m; });
    }
    return String(s);
  }

  /* When the language changes in Settings, relabel the menu button and redraw the page. */
  var _lastLang = '';
  function langSync() {
    var l = lang();
    if (l === _lastLang) return;
    if (_lastLang) _b.msg = '';
    _lastLang = l;
    var lbl = document.querySelector('#' + BTN_ID + ' .lbl');
    if (lbl) lbl.textContent = T('bonus');
    var h2 = document.querySelector('#' + PANE_ID + ' .hb-title');
    if (h2) h2.textContent = T('bonus');
    if (isActive() || _b.loaded) render();
  }

  /* Status colours: the same colours are used in the key, the count boxes and the edge of each card. */
  var KEY = { wait: '#e0a100', ok: '#16794a', changed: '#185fa5', no: '#c0392b', back: '#9aa0a6' };
  function keyOf(r) {
    if (r.status === 'pending_director') return 'wait';
    if (r.status === 'approved') return r.amountApproved != null && r.amountApproved !== r.amountRequested ? 'changed' : 'ok';
    if (r.status === 'rejected') return 'no';
    return 'back';
  }

  /* Folder of a request: active (waiting, or approved and not paid yet), done (paid), rejected (rejected or taken back). */
  function folderOf(r) {
    if (r.status === 'pending_director') return 'active';
    if (r.status === 'approved') return r.doneAt ? 'done' : 'active';
    return 'rejected';
  }

  /* ---------- styles ---------- */
  (function style() {
    if (document.getElementById('hrBonusStyle')) return;
    var s = document.createElement('style');
    s.id = 'hrBonusStyle';
    s.textContent =
      '#bonus .hb-card{border:1px solid #eadbe4;border-radius:14px;background:#fff;padding:14px;margin:0 0 12px}' +
      '#bonus .hb-card h3{margin:0 0 10px;font-size:16px;color:#3b0a2c}' +
      '#bonus .hb-people{display:flex;flex-direction:column;gap:6px;max-height:360px;overflow:auto}' +
      '#bonus .hb-person{all:unset;box-sizing:border-box;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;' +
      'padding:10px 12px;border:1px solid #eee;border-radius:10px;background:#faf8f9}' +
      '#bonus .hb-person.on{border-color:#8d015d;background:#fbf2f7}' +
      '#bonus .hb-person small{display:block;color:#777;font-size:12px;margin-top:2px}' +
      '#bonus .hb-person .hb-plus{color:#8d015d;font-weight:700;font-size:20px;line-height:1}' +
      '#bonus .hb-form{border:1px solid #8d015d;border-top:0;border-radius:0 0 10px 10px;margin:-8px 0 4px;padding:14px 12px 12px;background:#fff}' +
      '#bonus .hb-row{display:flex;gap:8px;align-items:stretch;margin-bottom:10px}' +
      '#bonus .hb-amount{flex:1;min-width:0;font-size:20px;font-weight:600;padding:10px 12px;border:1px solid #ccc;border-radius:10px}' +
      '#bonus .hb-cur{display:flex;border:1px solid #ccc;border-radius:10px;overflow:hidden;flex:none}' +
      '#bonus .hb-cur button{all:unset;cursor:pointer;padding:0 14px;display:flex;align-items:center;font-weight:600;color:#555}' +
      '#bonus .hb-cur button.on{background:#8d015d;color:#fff}' +
      '#bonus textarea.hb-note{width:100%;box-sizing:border-box;min-height:60px;padding:10px;border:1px solid #ccc;border-radius:10px;font:inherit;margin-bottom:10px}' +
      '#bonus .hb-acts{display:flex;gap:8px;flex-wrap:wrap}' +
      '#bonus .hb-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:10px 16px;border-radius:10px;font-weight:600;text-align:center;' +
      'border:1px solid #ccc;background:#fff;color:#333}' +
      '#bonus .hb-btn[disabled]{opacity:.5;pointer-events:none}' +
      '#bonus .hb-btn.pri{background:#8d015d;border-color:#8d015d;color:#fff}' +
      '#bonus .hb-btn.ok{background:#16794a;border-color:#16794a;color:#fff}' +
      '#bonus .hb-btn.no{background:#fff;border-color:#c0392b;color:#c0392b}' +
      '#bonus .hb-btn.grow{flex:1}' +
      '#bonus .hb-del-row{justify-content:flex-end;margin-top:10px;padding-top:10px;border-top:1px dashed #eee}' +
      '#bonus .hb-btn.hb-del{padding:6px 12px;font-size:13px}' +
      '#bonus .hb-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 12px}' +
      '#bonus .hb-tabs button{all:unset;cursor:pointer;padding:7px 12px;border-radius:999px;border:1px solid #e6cddc;background:#faf6f8;color:#8d015d;font-size:14px}' +
      '#bonus .hb-tabs button.on{background:#8d015d;color:#fff;border-color:#8d015d}' +
      '#bonus .hb-req{border:1px solid #eee;border-inline-start:5px solid #ccc;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff}' +
      '#bonus .hb-req.k-wait{border-inline-start-color:' + KEY.wait + '}#bonus .hb-req.k-ok{border-inline-start-color:' + KEY.ok + '}' +
      '#bonus .hb-req.k-changed{border-inline-start-color:' + KEY.changed + '}#bonus .hb-req.k-no{border-inline-start-color:' + KEY.no + '}' +
      '#bonus .hb-req.k-back{border-inline-start-color:' + KEY.back + '}' +
      '#bonus .hb-badge.changed{background:#e6effa;color:' + KEY.changed + '}' +
      '#bonus .hb-key{display:flex;flex-wrap:wrap;gap:8px 12px;margin:0 0 10px;font-size:12px;color:#5b6478}' +
      '#bonus .hb-key span{display:inline-flex;align-items:center;gap:5px}' +
      '#bonus .hb-key i{width:12px;height:12px;border-radius:3px;display:inline-block}' +
      '#bonus .hb-tiles{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 12px}' +
      '#bonus .hb-tile{flex:1 1 90px;border:1px solid #efe8ed;border-radius:10px;padding:8px 10px}' +
      '#bonus .hb-tile b{display:block;font-size:18px;font-weight:800}' +
      '#bonus .hb-tile small{font-size:12px;color:#5b6478}' +
      '#bonus .hb-req-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}' +
      '#bonus .hb-req-name{font-weight:700;color:#222}' +
      '#bonus .hb-req-sub{font-size:12px;color:#777;margin-top:2px}' +
      '#bonus .hb-req-amt{font-size:20px;font-weight:700;margin:8px 0 4px;color:#3b0a2c}' +
      '#bonus .hb-req-amt s{color:#999;font-weight:500;font-size:15px;margin-inline-end:6px}' +
      '#bonus .hb-amount{direction:ltr}' +
      'body.hr-lang-rtl #bonus .hb-amount{text-align:right}' +
      '#bonus .hb-req-line{font-size:13px;color:#555;margin-top:4px}' +
      '#bonus .hb-badge{flex:none;font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;white-space:nowrap}' +
      '#bonus .hb-badge.pending_director{background:#fff4d6;color:#8a6100}' +
      '#bonus .hb-badge.approved{background:#e3f5ec;color:#16794a}' +
      '#bonus .hb-badge.rejected{background:#fde8e6;color:#c0392b}' +
      '#bonus .hb-badge.cancelled{background:#eee;color:#666}' +
      '#bonus .hb-badge.done{background:#3b0a2c;color:#fff;margin-inline-start:4px}' +
      '#bonus .hb-badges{display:flex;flex-wrap:wrap;gap:4px;justify-content:flex-end}' +
      '#bonus .hb-tabs button .hb-fi{margin-inline-end:5px}' +
      '#bonus .hb-msg{margin:8px 0;font-size:14px;color:#c0392b}' +
      '#bonus .hb-msg.ok{color:#16794a}' +
      '#bonus .hb-totals{font-size:13px;color:#555;margin:-4px 0 10px}' +
      '#bonus .hb-search{width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid #ccc;border-radius:10px;margin-bottom:8px;font:inherit}' +
      '#' + BTN_ID + ' .hb-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;' +
      'border-radius:999px;background:#c0392b;color:#fff;font-size:11px;font-weight:700;margin-left:6px;box-sizing:border-box}' +
      '#' + BTN_ID + ' .hb-count[hidden]{display:none}' +
      'body.hr-field-nav #' + BTN_ID + '{position:relative}' +
      'body.hr-field-nav #' + BTN_ID + ' .hb-count{position:absolute;top:2px;right:18%;margin:0}';
    document.head.appendChild(s);
  })();

  /* ---------- menu button + page ---------- */
  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 12h.01M18 12h.01"/></svg>';

  function ensureDom() {
    var nav = document.querySelector('.side-nav');
    var main = document.querySelector('.main-area');
    if (!nav || !main) return false;
    if (!document.getElementById(BTN_ID)) {
      var btn = document.createElement('button');
      btn.className = 'tab-btn';
      btn.id = BTN_ID;
      btn.type = 'button';
      btn.style.display = 'none';
      btn.innerHTML = '<span class="nav-icon">' + ICON + '</span><span class="lbl">' + esc(T('bonus')) + '</span><span class="hb-count" hidden></span>';
      btn.addEventListener('click', function (ev) { open(ev); });
      var after = document.getElementById('tabBtnTeam');
      if (after && after.parentNode === nav) nav.insertBefore(btn, after.nextSibling);
      else nav.appendChild(btn);
    }
    if (!document.getElementById(PANE_ID)) {
      var pane = document.createElement('div');
      pane.id = PANE_ID;
      pane.className = 'tab-content';
      pane.innerHTML = '<div class="form-section"><h2 class="hb-title">' + esc(T('bonus')) + '</h2><div id="hrBonusHost"><p>' + esc(T('loading')) + '</p></div></div>';
      main.appendChild(pane);
    }
    return true;
  }

  function syncNav() {
    if (!ensureDom()) return;
    var btn = document.getElementById(BTN_ID);
    var want = canSee() ? '' : 'none';
    if (btn.style.display !== want) btn.style.display = want;
    if (want === 'none') {
      var pane = document.getElementById(PANE_ID);
      if (pane && pane.classList.contains('active')) pane.classList.remove('active');
    }
  }

  function open(ev) {
    if (!canSee()) return;
    var close = fn('hrCloseSettings_');
    try { if (close) close(); } catch (e) {}
    document.querySelectorAll('.tab-content').forEach(function (el) { el.classList.remove('active'); });
    document.querySelectorAll('.tab-btn').forEach(function (el) { el.classList.remove('active'); });
    document.getElementById(PANE_ID).classList.add('active');
    document.getElementById(BTN_ID).classList.add('active');
    if (ev && ev.preventDefault) ev.preventDefault();
    try { window.scrollTo(0, 0); } catch (e) {}
    _b.msg = '';
    load(true);
  }

  function isActive() {
    var pane = document.getElementById(PANE_ID);
    return !!(pane && pane.classList.contains('active'));
  }

  /* ---------- data ---------- */
  function api(body) {
    body.token = token();
    var f = fn('fetchJSONRetry');
    if (!f) return Promise.reject(new Error(T('pageLoading')));
    return f(body, 1, 45000).then(function (d) {
      if (!d || d.ok === false) {
        var code = d && d.error ? String(d.error) : '';
        var e = new Error(T('err_' + code, null, (d && d.message) || T('wrong')));
        e.code = code;
        throw e;
      }
      return d;
    });
  }

  function load(force) {
    if (_b.loading) return;
    if (_b.loaded && !force) { render(); return; }
    _b.loading = true;
    if (!_b.loaded) render();
    api({ action: 'listHrBonus' }).then(function (d) {
      _b.data = d;
      _b.loaded = true;
      if (!_b.filter) _b.filter = 'active';
    }).catch(function (err) {
      _b.msg = err.message || T('loadFail');
      _b.msgOk = false;
    }).then(function () {
      _b.loading = false;
      render();
      badge();
    });
  }

  function badge() {
    var btn = document.getElementById(BTN_ID);
    if (!btn) return;
    var el = btn.querySelector('.hb-count');
    var d = _b.data;
    var n = 0;
    if (d && d.canDecide) n = (d.rows || []).filter(function (r) { return r.status === 'pending_director'; }).length;
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = !n;
  }

  /* ---------- drawing ---------- */

  function render() {
    var host = document.getElementById('hrBonusHost');
    if (!host) return;
    if (!_b.loaded) {
      host.innerHTML = _b.loading ? '<p>' + esc(T('loading')) + '</p>' : '<p class="hb-msg">' + esc(_b.msg || T('loadFail')) + '</p>' +
        '<button type="button" class="hb-btn" data-hb="reload">' + esc(T('tryAgain')) + '</button>';
      return;
    }
    var d = _b.data || {};
    var h = '';
    if (d.canDecide) {
      h += '<p class="hr-tab-help">' + esc(T('helpDirector')) + '</p>';
    } else {
      h += '<p class="hr-tab-help">' + esc(T('helpAsk')) + '</p>';
    }
    if (_b.msg) h += '<p class="hb-msg' + (_b.msgOk ? ' ok' : '') + '">' + esc(_b.msg) + '</p>';
    if (d.message) h += '<p class="hb-msg">' + esc(T('notOnList', null, d.message)) + '</p>';
    if (d.canRequest) h += askCard(d);
    h += listCard(d);
    host.innerHTML = h;
    var amt = host.querySelector('.hb-amount');
    if (amt && _b.focusAmount) { _b.focusAmount = false; try { amt.focus(); } catch (e) {} }
  }

  function askCard(d) {
    var people = d.people || [];
    var h = '<div class="hb-card"><h3>' + esc(d.isStaff ? T('askTitleHr') : T('myEmployees')) + '</h3>';
    if (!people.length) return h + '<p>' + esc(d.isStaff ? T('noPeopleHr') : T('noPeopleLine')) + '</p></div>';
    if (people.length > 8) {
      h += '<input type="search" class="hb-search" data-hb-input="search" placeholder="' + esc(T('searchPh')) + '" value="' + esc(_b.search) + '" autocomplete="off">';
    }
    var q = _b.search.toLowerCase();
    var shown = people.filter(function (p) {
      if (!q) return true;
      return [p.code, p.name, p.job, p.department].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    h += '<div class="hb-people">';
    if (!shown.length) h += '<p>' + esc(T('noMatch')) + '</p>';
    shown.forEach(function (p) {
      var on = _b.open === p.code;
      h += '<button type="button" class="hb-person' + (on ? ' on' : '') + '" data-hb="pick" data-code="' + esc(p.code) + '">' +
        '<span><strong>' + esc(p.name) + '</strong><small>' + esc([p.code, p.job].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="hb-plus">' + (on ? '−' : '+') + '</span></button>';
      if (on) h += askForm(p);
    });
    h += '</div></div>';
    return h;
  }

  function askForm(p) {
    var f = _b.form || (_b.form = { amount: '', currency: 'IQD', reason: '' });
    return '<div class="hb-form">' +
      '<div class="hb-row">' +
      '<input class="hb-amount" data-hb-input="amount" inputmode="decimal" placeholder="' + esc(T('amountPh')) + '" autocomplete="off" value="' + esc(f.amount) + '">' +
      '<div class="hb-cur">' +
      '<button type="button" data-hb="cur" data-cur="IQD" class="' + (f.currency === 'IQD' ? 'on' : '') + '">IQD</button>' +
      '<button type="button" data-hb="cur" data-cur="USD" class="' + (f.currency === 'USD' ? 'on' : '') + '">USD</button>' +
      '</div></div>' +
      '<textarea class="hb-note" data-hb-input="reason" placeholder="' + esc(T('reasonPh')) + '">' + esc(f.reason) + '</textarea>' +
      '<div class="hb-acts"><button type="button" class="hb-btn pri grow" data-hb="send" data-code="' + esc(p.code) + '"' + (_b.busy ? ' disabled' : '') + '>' +
      esc(_b.busy ? T('sending') : T('sendDirector')) + '</button>' +
      '<button type="button" class="hb-btn" data-hb="pick" data-code="' + esc(p.code) + '">' + esc(T('cancel')) + '</button></div>' +
      '</div>';
  }

  function listCard(d) {
    var rows = d.rows || [];
    var count = function (fo) { return rows.filter(function (r) { return folderOf(r) === fo; }).length; };
    var folders = [
      ['active', '\uD83D\uDCC2', T('folderActive', { n: count('active') })],
      ['done', '\u2705', T('folderDone', { n: count('done') })],
      ['rejected', '\uD83D\uDDC2\uFE0F', T('folderRejected', { n: count('rejected') })]
    ];
    if (folders.every(function (f) { return f[0] !== _b.filter; })) _b.filter = 'active';
    var h = '<div class="hb-card"><h3>' + esc(d.canDecide ? T('requestsTitle') : T('myRequestsTitle')) + '</h3><div class="hb-tabs">';
    folders.forEach(function (t) {
      h += '<button type="button" data-hb="filter" data-f="' + t[0] + '" class="' + (_b.filter === t[0] ? 'on' : '') + '">' +
        '<span class="hb-fi" aria-hidden="true">' + t[1] + '</span>' + esc(t[2]) + '</button>';
    });
    h += '</div>';
    if (_b.filter === 'active') h += '<p class="hr-tab-help" style="margin-top:0">' + esc(T('helpActive')) + '</p>';
    var list = rows.filter(function (r) { return folderOf(r) === _b.filter; });
    // Active: the ones waiting for the director first, then approved ones to pay.
    if (_b.filter === 'active') {
      list = list.filter(function (r) { return r.status === 'pending_director'; })
        .concat(list.filter(function (r) { return r.status !== 'pending_director'; }));
    }
    h += guide(list, _b.filter);
    if (!list.length) h += '<p>' + esc(T('noRequests')) + '</p>';
    list.forEach(function (r) { h += reqCard(r, d); });
    return h + '</div>';
  }

  /* Colour key and count boxes for the open folder, like the Attendance page. */
  function guide(rows, folder) {
    var sq = function (k, label) { return '<span><i style="background:' + KEY[k] + '"></i>' + esc(T(label)) + '</span>'; };
    var keys = folder === 'active' ? [['wait', 'keyWait'], ['ok', 'keyOk'], ['changed', 'keyChanged']]
      : folder === 'done' ? [['ok', 'keyOk'], ['changed', 'keyChanged']]
      : [['no', 'keyNo'], ['back', 'keyBack']];
    var h = '<div class="hb-key">' + keys.map(function (k) { return sq(k[0], k[1]); }).join('') + '</div>';
    var n = { wait: 0, ok: 0, changed: 0, no: 0, back: 0 };
    var sum = {};
    rows.forEach(function (r) {
      n[keyOf(r)]++;
      if (r.status === 'approved') sum[r.currency] = (sum[r.currency] || 0) + Number(r.amountApproved || 0);
    });
    var tile = function (num, label, c) {
      return '<div class="hb-tile"><b' + (c ? ' style="color:' + c + '"' : '') + '><bdi>' + esc(num) + '</bdi></b><small>' + esc(T(label)) + '</small></div>';
    };
    h += '<div class="hb-tiles">';
    if (folder === 'active') h += tile(n.wait, 'tileWait', KEY.wait) + tile(n.ok + n.changed, 'tileToPay', KEY.ok);
    else if (folder === 'done') h += tile(n.ok + n.changed, 'tileDone', KEY.ok);
    else h += tile(n.no, 'tileNo', KEY.no) + tile(n.back, 'tileBack', KEY.back);
    var totalLabel = folder === 'active' ? 'tileTotalToPay' : 'tileTotalPaid';
    if (folder !== 'rejected') ['IQD', 'USD'].forEach(function (c) { if (sum[c]) h += tile(money(sum[c], c), totalLabel); });
    return h + '</div>';
  }

  function reqCard(r, d) {
    var changed = r.status === 'approved' && r.amountApproved != null && r.amountApproved !== r.amountRequested;
    var amt = r.status === 'approved'
      ? (changed ? '<s><bdi>' + esc(money(r.amountRequested, r.currency)) + '</bdi></s>' : '') + '<bdi>' + esc(money(r.amountApproved, r.currency)) + '</bdi>'
      : '<bdi>' + esc(money(r.amountRequested, r.currency)) + '</bdi>';
    var h = '<div class="hb-req k-' + keyOf(r) + '"><div class="hb-req-top"><div>' +
      '<div class="hb-req-name">' + esc(r.empName) + '</div>' +
      '<div class="hb-req-sub">' + esc([r.no, r.empCode, r.empJob].filter(Boolean).join(' · ')) + '</div></div>' +
      '<span class="hb-badges"><span class="hb-badge ' + esc(changed ? 'changed' : r.status) + '">' + esc(changed ? T('st_changed') : T('st_' + r.status, null, r.status)) + '</span>' +
      (r.doneAt ? '<span class="hb-badge done">' + esc(T('st_done')) + '</span>' : '') + '</span></div>' +
      '<div class="hb-req-amt">' + amt + '</div>';
    if (r.reason) h += '<div class="hb-req-line"><strong>' + esc(T('reason')) + '</strong> ' + esc(r.reason) + '</div>';
    h += '<div class="hb-req-line">' + esc(T('askedBy', { name: r.requestedByName || r.requestedBy })) + (r.requestedAs === 'hr' ? ' ' + esc(T('hrTag')) : '') + ' · ' + esc(niceDate(r.createdAt)) + '</div>';
    if (r.status === 'approved' || r.status === 'rejected') {
      h += '<div class="hb-req-line">' + esc(T(r.status === 'approved' ? 'approvedBy' : 'rejectedBy', { name: r.directorName || T('director') })) + ' · ' + esc(niceDate(r.decidedAt)) + '</div>';
    }
    if (r.directorNote) h += '<div class="hb-req-line"><strong>' + esc(T('directorNote')) + '</strong> ' + esc(r.directorNote) + '</div>';
    if (r.doneAt) h += '<div class="hb-req-line"><strong>' + esc(T('doneBy', { name: r.doneByName || '—' })) + '</strong> · ' + esc(niceDate(r.doneAt)) + '</div>';
    if (r.status === 'approved' && d.canMarkDone) {
      h += '<div class="hb-acts" style="margin-top:10px">' + (r.doneAt
        ? '<button type="button" class="hb-btn" data-hb="undone" data-id="' + esc(r.id) + '"' + (_b.busy ? ' disabled' : '') + '>' + esc(T('moveBack')) + '</button>'
        : '<button type="button" class="hb-btn ok" data-hb="done" data-id="' + esc(r.id) + '"' + (_b.busy ? ' disabled' : '') + '>\u2713 ' + esc(T('markDone')) + '</button>') + '</div>';
    }
    if (r.status === 'pending_director') {
      if (d.canDecide) h += decideBox(r);
      else if (r.mine || d.isStaff) {
        h += '<div class="hb-acts" style="margin-top:10px"><button type="button" class="hb-btn no" data-hb="cancel" data-id="' + esc(r.id) + '"' + (_b.busy ? ' disabled' : '') + '>' + esc(T('takeBack')) + '</button></div>';
      }
    }
    if (d.canDelete) {
      h += '<div class="hb-acts hb-del-row"><button type="button" class="hb-btn no hb-del" data-hb="delete" data-id="' + esc(r.id) + '"' +
        (_b.busy ? ' disabled' : '') + '>' + esc(T('delete')) + '</button></div>';
    }
    return h + '</div>';
  }

  function decideBox(r) {
    var dis = _b.busy ? ' disabled' : '';
    var mode = _b.act && _b.act.id === r.id ? _b.act.mode : '';
    if (mode === 'change') {
      return '<div style="margin-top:10px"><div class="hb-row">' +
        '<input class="hb-amount" data-hb-input="newAmount" data-cur="' + esc(r.currency) + '" inputmode="decimal" value="' + esc(_b.act.amount) + '">' +
        '<div class="hb-cur"><button type="button" class="on">' + esc(r.currency) + '</button></div></div>' +
        '<textarea class="hb-note" data-hb-input="note" placeholder="' + esc(T('notePh')) + '">' + esc(_b.act.note || '') + '</textarea>' +
        '<div class="hb-acts"><button type="button" class="hb-btn ok grow" data-hb="approveNew" data-id="' + esc(r.id) + '"' + dis + '>' + esc(T('approveNew')) + '</button>' +
        '<button type="button" class="hb-btn" data-hb="actClose"' + dis + '>' + esc(T('back')) + '</button></div></div>';
    }
    if (mode === 'reject') {
      return '<div style="margin-top:10px">' +
        '<textarea class="hb-note" data-hb-input="note" placeholder="' + esc(T('whyPh')) + '">' + esc(_b.act.note || '') + '</textarea>' +
        '<div class="hb-acts"><button type="button" class="hb-btn no grow" data-hb="rejectGo" data-id="' + esc(r.id) + '"' + dis + '>' + esc(T('rejectGo')) + '</button>' +
        '<button type="button" class="hb-btn" data-hb="actClose"' + dis + '>' + esc(T('back')) + '</button></div></div>';
    }
    return '<div class="hb-acts" style="margin-top:10px">' +
      '<button type="button" class="hb-btn ok grow" data-hb="approve" data-id="' + esc(r.id) + '"' + dis + '>' + esc(T('approve')) + '</button>' +
      '<button type="button" class="hb-btn grow" data-hb="change" data-id="' + esc(r.id) + '"' + dis + '>' + esc(T('change')) + '</button>' +
      '<button type="button" class="hb-btn no grow" data-hb="reject" data-id="' + esc(r.id) + '"' + dis + '>' + esc(T('reject')) + '</button></div>';
  }

  /* ---------- actions ---------- */
  function rowById(id) {
    var rows = (_b.data && _b.data.rows) || [];
    for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
    return null;
  }
  function putRow(row) {
    if (!_b.data || !row) return;
    var rows = _b.data.rows || (_b.data.rows = []);
    for (var i = 0; i < rows.length; i++) {
      if (rows[i].id === row.id) { rows[i] = row; return; }
    }
    rows.unshift(row);
  }
  function run(body, okText, after) {
    if (_b.busy) return;
    _b.busy = true;
    _b.msg = '';
    render();
    api(body).then(function (d) {
      putRow(d.row);
      _b.msg = okText;
      _b.msgOk = true;
      if (after) after(d);
    }).catch(function (err) {
      _b.msg = err.message || T('wrong');
      _b.msgOk = false;
      // Someone else may have decided it already: show the latest.
      if (err.code === 'bad_status' || err.code === 'already_done' || err.code === 'not_done') setTimeout(function () { load(true); }, 0);
    }).then(function () {
      _b.busy = false;
      render();
      badge();
    });
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('#bonus [data-hb]') : null;
    if (!t) return;
    var what = t.getAttribute('data-hb');
    var id = t.getAttribute('data-id') || '';
    if (what === 'reload') { load(true); return; }
    if (what === 'filter') { _b.filter = t.getAttribute('data-f'); _b.msg = ''; render(); return; }
    if (what === 'pick') {
      var code = t.getAttribute('data-code');
      if (_b.open === code) { _b.open = ''; }
      else { _b.open = code; _b.form = { amount: '', currency: (_b.form && _b.form.currency) || 'IQD', reason: '' }; _b.focusAmount = true; }
      _b.msg = '';
      render();
      return;
    }
    if (what === 'cur') {
      if (!_b.form) return;
      _b.form.currency = t.getAttribute('data-cur') === 'USD' ? 'USD' : 'IQD';
      _b.form.amount = groupDigits(_b.form.amount, _b.form.currency);
      render();
      return;
    }
    if (what === 'send') {
      var f = _b.form || {};
      var amount = plain(f.amount);
      if (!amount || !(Number(amount) > 0)) { _b.msg = T('typeAmount'); _b.msgOk = false; render(); return; }
      var person = ((_b.data && _b.data.people) || []).filter(function (p) { return p.code === t.getAttribute('data-code'); })[0];
      if (!confirm(T('cfSend', { amount: money(amount, f.currency), name: person ? person.name : T('thisEmployee') }))) return;
      run({ action: 'addHrBonus', empCode: t.getAttribute('data-code'), amount: amount, currency: f.currency, reason: f.reason || '' },
        T('sent'), function () { _b.open = ''; _b.form = null; _b.filter = 'active'; });
      return;
    }
    if (what === 'delete') {
      var rd = rowById(id);
      if (!rd || !confirm(T('cfDelete', { name: rd.empName, no: rd.no }))) return;
      if (_b.busy) return;
      _b.busy = true;
      _b.msg = '';
      render();
      api({ action: 'deleteHrBonus', bonusId: id }).then(function () {
        _b.data.rows = (_b.data.rows || []).filter(function (x) { return x.id !== id; });
        if (_b.act && _b.act.id === id) _b.act = '';
        _b.msg = T('deletedMsg');
        _b.msgOk = true;
      }).catch(function (err) {
        _b.msg = err.message || T('wrong');
        _b.msgOk = false;
      }).then(function () {
        _b.busy = false;
        render();
        badge();
      });
      return;
    }
    if (what === 'done' || what === 'undone') {
      var rdn = rowById(id);
      if (!rdn) return;
      var yes = what === 'done'
        ? confirm(T('cfMarkDone', { amount: money(rdn.amountApproved, rdn.currency), name: rdn.empName }))
        : confirm(T('cfMoveBack', { name: rdn.empName }));
      if (!yes) return;
      run({ action: 'doneHrBonus', bonusId: id, done: what === 'done' }, T(what === 'done' ? 'doneMsg' : 'movedBackMsg'));
      return;
    }
    if (what === 'cancel') {
      if (!confirm(T('cfTakeBack'))) return;
      run({ action: 'cancelHrBonus', bonusId: id }, T('takenBack'));
      return;
    }
    if (what === 'approve') {
      var r = rowById(id);
      if (!r) return;
      if (!confirm(T('cfApprove', { amount: money(r.amountRequested, r.currency), name: r.empName }))) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'approve' }, T('approvedMsg'));
      return;
    }
    if (what === 'change') {
      var rc = rowById(id);
      if (!rc) return;
      _b.act = { id: id, mode: 'change', amount: groupDigits(String(rc.amountRequested), rc.currency), note: '' };
      _b.msg = '';
      render();
      return;
    }
    if (what === 'reject') { _b.act = { id: id, mode: 'reject', note: '' }; _b.msg = ''; render(); return; }
    if (what === 'actClose') { _b.act = ''; render(); return; }
    if (what === 'approveNew') {
      var rn = rowById(id);
      var na = plain(_b.act && _b.act.amount);
      if (!rn || !na || !(Number(na) > 0)) { _b.msg = T('typeNew'); _b.msgOk = false; render(); return; }
      if (!confirm(T('cfApproveNew', { amount: money(na, rn.currency), name: rn.empName, asked: money(rn.amountRequested, rn.currency) }))) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'approve', amount: na, note: _b.act.note || '' }, T('approvedNewMsg'),
        function () { _b.act = ''; });
      return;
    }
    if (what === 'rejectGo') {
      var rr = rowById(id);
      if (!rr || !confirm(T('cfReject', { name: rr.empName }))) return;
      run({ action: 'decideHrBonus', bonusId: id, decision: 'reject', note: (_b.act && _b.act.note) || '' }, T('rejectedMsg'),
        function () { _b.act = ''; });
    }
  });

  /* Typing does not redraw the page (keeps the phone keyboard open); it only remembers the value. */
  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.closest || !t.closest('#bonus')) return;
    var k = t.getAttribute('data-hb-input');
    if (!k) return;
    if (k === 'amount' || k === 'newAmount') {
      var cur = k === 'amount' ? ((_b.form && _b.form.currency) || 'IQD') : (t.getAttribute('data-cur') || 'IQD');
      var before = t.value;
      var pos = t.selectionStart;
      var digitsBefore = before.slice(0, pos == null ? before.length : pos).replace(/,/g, '').length;
      var next = groupDigits(before, cur);
      if (next !== before) {
        t.value = next;
        // Keep the cursor after the same digit.
        var i = 0, seen = 0;
        while (i < next.length && seen < digitsBefore) { if (next[i] !== ',') seen++; i++; }
        try { t.setSelectionRange(i, i); } catch (e) {}
      }
      if (k === 'amount' && _b.form) _b.form.amount = next;
      if (k === 'newAmount' && _b.act) _b.act.amount = next;
      return;
    }
    if (k === 'reason' && _b.form) _b.form.reason = t.value;
    if (k === 'note' && _b.act) _b.act.note = t.value;
    if (k === 'search') {
      _b.search = t.value;
      var at = t.selectionStart;
      render();
      var s = document.querySelector('#bonus .hb-search');
      if (s) { s.focus(); try { s.setSelectionRange(at, at); } catch (e) {} }
    }
  });

  /* The page's Refresh button also reloads Bonus when it is open. */
  function hookRefresh() {
    var r = fn('hrRefresh_');
    if (!r || r.__hb) return;
    var wrapped = function () {
      if (isActive()) load(true);
      return r.apply(this, arguments);
    };
    wrapped.__hb = true;
    window.hrRefresh_ = wrapped;
  }

  /* Count of waiting requests on the director's button, checked now and then. */
  var _lastBadge = 0;
  function tick() {
    syncNav();
    langSync();
    hookRefresh();
    if (!canSee()) return;
    if (_b.wantOpen) {
      _b.wantOpen = false;
      open(null);
      return;
    }
    if (role('hrIsDirector_') && !_b.loading && !isActive() && Date.now() - _lastBadge > 120000) {
      _lastBadge = Date.now();
      api({ action: 'listHrBonus' }).then(function (d) { _b.data = d; _b.loaded = true; if (!_b.filter) _b.filter = 'active'; badge(); }).catch(function () {});
    }
  }

  // A tap on a "Bonus request" alert opens hr-leave.html#bonus.
  if (String(location.hash || '').toLowerCase() === '#bonus') _b.wantOpen = true;
  window.addEventListener('hashchange', function () {
    if (String(location.hash || '').toLowerCase() === '#bonus') { _b.wantOpen = true; tick(); }
  });

  window.hrBonusOpen_ = function () { open(null); };

  function start() {
    tick();
    setInterval(tick, 1000);
    if (typeof MutationObserver === 'function') {
      var side = document.querySelector('.sidebar');
      if (side) {
        var mo = new MutationObserver(function () { mo.takeRecords(); syncNav(); });
        mo.observe(side, { attributes: true, attributeFilter: ['style', 'class'], subtree: true });
      }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
