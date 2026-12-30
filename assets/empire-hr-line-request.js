/* Request leave tab — 2026-12-30 (E2 only for now).
 * Line manager: picks one of their own employees, the type of leave, the dates and days (also 2.5 days, or 2 days and 3 hours) / half day / hours,
 * and sends it to HR. The manager's e-signature goes on the paper by itself.
 * Everyone with Employee, line manager or HR access can ask for their own leave (My leave): then the e-signature goes in the Employee box.
 * HR staff: see the waiting requests with the HR-F-06 paper already filled, and approve (→ director) or reject.
 * Managers and employees: this tab replaces their "Leave requests" tab (2026-12-30). Papers that still need their signature show
 * as a card on top, and every request they sent is in Archive with its status (HR, line manager, director, confirmed).
 * Server: empire-api listHrLineRequests / addHrLineRequest / decideHrLineRequest (handlers_hr_line_request.ts).
 *
 * The HR-F-06 files are locked, so this file adds its own menu button and page at run time, like the Bonus tab.
 * It is loaded by empire-company-hr.js. The paper picture is drawn by the page's own hrBuildBakedSavedPaper_. */
(function () {
  'use strict';

  var PANE_ID = 'leaveask';
  var BTN_ID = 'tabBtnLeaveAsk';
  var HOURS = [1, 2, 3, 4, 5, 6, 7];
  var _s = { data: null, loading: false, busy: false, open: '', form: null, search: '', paper: null, reject: null, msg: '', msgOk: false };

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function fn(name) { return typeof window[name] === 'function' ? window[name] : null; }
  function role(name) { var f = fn(name); try { return f ? !!f() : false; } catch (e) { return false; } }
  function token() { var f = fn('hrToken_'); return f ? f() : ''; }
  function company() { var f = fn('empireGetCompany'); try { return f ? String(f() || 'E2') : 'E2'; } catch (e) { return 'E2'; } }
  function canSee() {
    return !!token() && company() !== 'E3' && (role('hrIsHrStaff_') || role('hrIsLine_') || role('hrIsEmployeeWrite_'));
  }

  /* Managers and employees: Request leave takes the place of Leave requests. HR staff and the director keep their tabs. */
  function isField() { return canSee() && !role('hrIsHrStaff_') && !role('hrIsDirector_'); }

  /* ---------- languages: follows Settings → language, like the Bonus tab ---------- */
  var STR = {
    en: {
      tabLine: 'Request leave', tabHr: 'Approve leave', loading: 'Loading…', loadFail: 'Could not load leave requests.', tryAgain: 'Try again',
      wrong: 'Something went wrong.', helpLine: 'Tap your own name or an employee, choose the leave and send it to HR. Your e-signature is added for you.',
      helpHr: 'Leave requests sent to HR. The paper is already filled in. Approve sends it on: to the line manager if one must sign, then the director.', helpOwn: 'Tap your name, choose the leave and send it to HR. Your e-signature is added for you.', alertsOwn: 'Get an alert on this device when your request is answered.', err_only_own: 'You can request only your own leave.', toSign: 'Waiting for your signature ({n})', toSignHint: 'These papers need your e-signature. Then they go to the director.', openPapers: 'Open and sign', w_hr: 'Waiting for HR', w_line: 'Waiting for line manager', w_director: 'Waiting for director', w_no: 'Rejected', w_rej_hr: 'Rejected by HR', w_rej_dir: 'Rejected by director', archHelp: 'Every leave request you sent and every paper you signed, with where it is now: HR, line manager, director, or confirmed.', archEmpty: 'No leave requests or signed papers yet.', sentArch: 'Sent to HR. Follow it in Archive.', myLeave: 'My leave', ownLeave: 'Own leave', nextLine: 'After you approve: {mgr} signs as line manager, then the director.', cfApproveLine: 'Approve the leave of {name} and send it to {mgr}?', approvedLine: 'Approved and sent to {mgr}.', st_pending_line: 'HR approved, waiting for line manager',
      myEmployees: 'My employees', noPeople: 'No employees are assigned to you.', searchPh: 'Search name or code', noMatch: 'No employee matches.',
      daysLeft: 'Days left: {n}', type: 'Type of leave', other: 'What kind of leave?', howLong: 'How long?', unit_days: 'Days', unit_half: 'Half day',
      unit_hours: 'Hours', date: 'Date', from: 'From', to: 'To', days: 'Full days',
      daysHint: 'Every day between the two dates is counted. Lower the full days if some are days off.', hours: 'How many hours?', hoursHint: '8 hours = 1 day',
      send: 'Send to HR', sending: 'Sending…', cancel: 'Cancel', cfSend: 'Send this leave request to HR?', sent: 'Sent to HR.',
      myRequests: 'My requests', none: 'No requests yet.', waitingHr: 'Requests waiting for HR', noneWaiting: 'No requests are waiting.',
      st_pending_hr: 'Waiting for HR', st_pending_director: 'HR approved, waiting for director', st_done: 'Director confirmed',
      st_rejected_hr: 'Rejected by HR', st_rejected_dir: 'Rejected by director', reason: 'Reason:', by: 'Requested by {name}',
      viewPaper: 'View paper', hidePaper: 'Hide paper', approve: 'Approve', reject: 'Reject', rejectGo: 'Reject request', back: 'Back', whyPh: 'Why? The line manager will see this.',
      cfApprove: 'Approve the leave of {name} and send it to the director?', approved: 'Approved and sent to the director.', rejected: 'Rejected. The line manager can see the reason.',
      alerts: 'Get an alert on this device when a request arrives.', allow: 'Allow alerts', halfDay: 'Half day', nDays: '{n} days', oneDay: '1 day', nHours: '{n} hours', oneHour: '1 hour',
      err_not_on_list: 'Your login is not on the Employees list, so your employees cannot be shown. Ask HR.',
      err_missing_signature: 'Your e-signature is not on this account yet. Ask admin to upload it on Users.',
      err_bad_start: 'Choose the start date.', err_bad_end: 'Choose the end date.', err_end_before_start: 'The end date is before the start date.',
      err_bad_days: 'The dates cover {n} day(s), but you asked for more. Change the To date or the number of days.', err_no_full: 'Write how many full days (1 or more), or choose Half day or Hours at the top.', err_bad_part: 'Choose morning or afternoon.', err_bad_hours: 'Choose how many hours.',
      extra: 'Plus part of a day?', ex_none: 'No', ex_half: 'Half day', ex_hours: 'Hours', whichHalf: 'Which half of the day?', am: 'Morning', pm: 'Afternoon', total: 'Total: {n}', oneHalfDay: '1.5 day', dayHours: '{d} and {h}', err_bad_other: 'Write what kind of leave it is.', err_missing_reason: 'Write why you reject it.',
      err_bad_status: 'This leave request was already decided.', err_not_your_team: 'You can request leave only for yourself and your own employees.'
    },
    ar: {
      tabLine: 'طلب إجازة', tabHr: 'الموافقة على الإجازات', loading: 'جارٍ التحميل…', loadFail: 'تعذّر تحميل طلبات الإجازة.', tryAgain: 'حاول مرة أخرى',
      wrong: 'حدث خطأ.', helpLine: 'اضغط على اسمك أو على موظف، اختر الإجازة وأرسلها إلى الموارد البشرية. يُضاف توقيعك تلقائياً.',
      helpHr: 'طلبات الإجازة المرسلة إلى الموارد البشرية. الورقة معبأة مسبقاً. الموافقة ترسلها إلى المدير المباشر إذا كان توقيعه مطلوباً، ثم إلى المدير.', helpOwn: 'اضغط على اسمك، اختر الإجازة وأرسلها إلى الموارد البشرية. يُضاف توقيعك تلقائياً.', alertsOwn: 'استلم تنبيهاً على هذا الجهاز عند الرد على طلبك.', err_only_own: 'يمكنك طلب إجازتك فقط.', toSign: 'بانتظار توقيعك ({n})', toSignHint: 'هذه الأوراق تحتاج إلى توقيعك، ثم تذهب إلى المدير.', openPapers: 'فتح وتوقيع', w_hr: 'بانتظار الموارد البشرية', w_line: 'بانتظار المدير المباشر', w_director: 'بانتظار المدير', w_no: 'مرفوض', w_rej_hr: 'رفضته الموارد البشرية', w_rej_dir: 'رفضه المدير', archHelp: 'كل طلب إجازة أرسلته وكل ورقة وقّعتها، مع مكانها الآن: الموارد البشرية، المدير المباشر، المدير، أو مؤكدة.', archEmpty: 'لا توجد طلبات إجازة أو أوراق موقّعة بعد.', sentArch: 'أُرسل إلى الموارد البشرية. تابعه في الأرشيف.', myLeave: 'إجازتي', ownLeave: 'إجازة شخصية', nextLine: 'بعد موافقتك: يوقّع {mgr} كمدير مباشر، ثم المدير.', cfApproveLine: 'الموافقة على إجازة {name} وإرسالها إلى {mgr}؟', approvedLine: 'تمت الموافقة وأُرسلت إلى {mgr}.', st_pending_line: 'وافقت الموارد البشرية، بانتظار المدير المباشر',
      myEmployees: 'موظفيّ', noPeople: 'لا يوجد موظفون تابعون لك.', searchPh: 'ابحث بالاسم أو الرمز', noMatch: 'لا يوجد موظف مطابق.',
      daysLeft: 'الأيام المتبقية: {n}', type: 'نوع الإجازة', other: 'ما نوع الإجازة؟', howLong: 'كم المدة؟', unit_days: 'أيام', unit_half: 'نصف يوم',
      unit_hours: 'ساعات', date: 'التاريخ', from: 'من', to: 'إلى', days: 'أيام كاملة',
      daysHint: 'تُحسب كل الأيام بين التاريخين. قلّل العدد إذا كان بينها أيام عطلة.', hours: 'كم ساعة؟', hoursHint: '8 ساعات = يوم واحد',
      send: 'إرسال إلى الموارد البشرية', sending: 'جارٍ الإرسال…', cancel: 'إلغاء', cfSend: 'إرسال طلب الإجازة هذا إلى الموارد البشرية؟', sent: 'أُرسل إلى الموارد البشرية.',
      myRequests: 'طلباتي', none: 'لا توجد طلبات بعد.', waitingHr: 'طلبات بانتظار الموارد البشرية', noneWaiting: 'لا توجد طلبات بالانتظار.',
      st_pending_hr: 'بانتظار الموارد البشرية', st_pending_director: 'وافقت الموارد البشرية، بانتظار المدير', st_done: 'أكّده المدير',
      st_rejected_hr: 'رفضته الموارد البشرية', st_rejected_dir: 'رفضه المدير', reason: 'السبب:', by: 'طلبه {name}',
      viewPaper: 'عرض الورقة', hidePaper: 'إخفاء الورقة', approve: 'موافقة', reject: 'رفض', rejectGo: 'ارفض الطلب', back: 'رجوع', whyPh: 'لماذا؟ سيرى المدير المباشر هذا.',
      cfApprove: 'الموافقة على إجازة {name} وإرسالها إلى المدير؟', approved: 'تمت الموافقة وأُرسلت إلى المدير.', rejected: 'تم الرفض. يمكن للمدير المباشر رؤية السبب.',
      alerts: 'استلم تنبيهاً على هذا الجهاز عند وصول طلب.', allow: 'السماح بالتنبيهات', halfDay: 'نصف يوم', nDays: '{n} أيام', oneDay: 'يوم واحد', nHours: '{n} ساعات', oneHour: 'ساعة واحدة',
      err_not_on_list: 'حسابك غير موجود في قائمة الموظفين، لذلك لا يمكن عرض موظفيك. راجع الموارد البشرية.',
      err_missing_signature: 'توقيعك الإلكتروني غير موجود في هذا الحساب بعد. اطلب من المسؤول رفعه.',
      err_bad_start: 'اختر تاريخ البداية.', err_bad_end: 'اختر تاريخ النهاية.', err_end_before_start: 'تاريخ النهاية قبل تاريخ البداية.',
      err_bad_days: 'التاريخان يغطيان {n} يوم فقط، وطلبت أكثر. غيّر تاريخ النهاية أو عدد الأيام.', err_no_full: 'اكتب عدد الأيام الكاملة (1 أو أكثر)، أو اختر نصف يوم أو ساعات في الأعلى.', err_bad_part: 'اختر صباحاً أو بعد الظهر.', err_bad_hours: 'اختر عدد الساعات.',
      extra: 'مع جزء من يوم؟', ex_none: 'لا', ex_half: 'نصف يوم', ex_hours: 'ساعات', whichHalf: 'أي نصف من اليوم؟', am: 'صباحاً', pm: 'بعد الظهر', total: 'المجموع: {n}', oneHalfDay: 'يوم ونصف', dayHours: '{d} و{h}', err_bad_other: 'اكتب نوع الإجازة.', err_missing_reason: 'اكتب سبب الرفض.',
      err_bad_status: 'تم البت في هذا الطلب من قبل.', err_not_your_team: 'يمكنك طلب إجازة لنفسك ولموظفيك فقط.'
    },
    ckb: {
      tabLine: 'داواکردنی مۆڵەت', tabHr: 'پەسەندکردنی مۆڵەت', loading: 'باردەکرێت…', loadFail: 'داواکارییەکانی مۆڵەت بارنەکران.', tryAgain: 'دووبارە هەوڵ بدەوە',
      wrong: 'هەڵەیەک ڕوویدا.', helpLine: 'ناوی خۆت یان کارمەندێک هەڵبژێرە، مۆڵەتەکە دیاری بکە و بینێرە بۆ HR. واژۆکەت خۆکارانە زیاد دەکرێت.',
      helpHr: 'داواکارییەکانی مۆڵەت کە بۆ HR نێردراون. کاغەزەکە پێشتر پڕکراوەتەوە. پەسەندکردن دەینێرێت بۆ بەڕێوەبەری ڕاستەوخۆ ئەگەر واژۆی پێویست بێت، پاشان بۆ بەڕێوەبەر.', helpOwn: 'ناوی خۆت هەڵبژێرە، مۆڵەتەکە دیاری بکە و بینێرە بۆ HR. واژۆکەت خۆکارانە زیاد دەکرێت.', alertsOwn: 'کاتێک وەڵامی داواکارییەکەت دەدرێتەوە، ئاگادارکردنەوە لەم ئامێرە وەربگرە.', err_only_own: 'تەنها داوای مۆڵەتی خۆت دەتوانیت بکەیت.', toSign: 'چاوەڕوانی واژۆی تۆیە ({n})', toSignHint: 'ئەم کاغەزانە پێویستیان بە واژۆی تۆیە، پاشان دەچن بۆ بەڕێوەبەر.', openPapers: 'بیکەرەوە و واژۆ بکە', w_hr: 'چاوەڕوانی HR', w_line: 'چاوەڕوانی بەڕێوەبەری ڕاستەوخۆ', w_director: 'چاوەڕوانی بەڕێوەبەر', w_no: 'ڕەتکراوە', w_rej_hr: 'HR ڕەتی کردەوە', w_rej_dir: 'بەڕێوەبەر ڕەتی کردەوە', archHelp: 'هەموو ئەو داواکاری مۆڵەتانەی ناردووتن و ئەو کاغەزانەی واژۆت کردوون، لەگەڵ شوێنی ئێستایان: HR، بەڕێوەبەری ڕاستەوخۆ، بەڕێوەبەر، یان پەسەندکراو.', archEmpty: 'هێشتا هیچ داواکاری مۆڵەت یان کاغەزی واژۆکراو نییە.', sentArch: 'نێردرا بۆ HR. لە ئەرشیف بەدوایدا بچۆ.', myLeave: 'مۆڵەتی خۆم', ownLeave: 'مۆڵەتی خۆی', nextLine: 'دوای پەسەندکردنت: {mgr} وەک بەڕێوەبەری ڕاستەوخۆ واژۆ دەکات، پاشان بەڕێوەبەر.', cfApproveLine: 'مۆڵەتی {name} پەسەند بکرێت و بنێردرێت بۆ {mgr}؟', approvedLine: 'پەسەندکرا و نێردرا بۆ {mgr}.', st_pending_line: 'HR پەسەندی کرد، چاوەڕوانی بەڕێوەبەری ڕاستەوخۆ',
      myEmployees: 'کارمەندەکانم', noPeople: 'هیچ کارمەندێک بۆ تۆ دیاری نەکراوە.', searchPh: 'گەڕان بە ناو یان کۆد', noMatch: 'هیچ کارمەندێک نەدۆزرایەوە.',
      daysLeft: 'ڕۆژی ماوە: {n}', type: 'جۆری مۆڵەت', other: 'چ جۆرە مۆڵەتێکە؟', howLong: 'بۆ چەند کات؟', unit_days: 'ڕۆژ', unit_half: 'نیو ڕۆژ',
      unit_hours: 'کاتژمێر', date: 'بەروار', from: 'لە', to: 'بۆ', days: 'ڕۆژی تەواو',
      daysHint: 'هەموو ڕۆژەکانی نێوان دوو بەروارەکە دەژمێردرێن. ئەگەر پشوویان تێدایە کەمی بکەوە.', hours: 'چەند کاتژمێر؟', hoursHint: '8 کاتژمێر = 1 ڕۆژ',
      send: 'ناردن بۆ HR', sending: 'دەنێردرێت…', cancel: 'پاشگەزبوونەوە', cfSend: 'ئەم داواکاری مۆڵەتە بنێردرێت بۆ HR؟', sent: 'نێردرا بۆ HR.',
      myRequests: 'داواکارییەکانم', none: 'هێشتا هیچ داواکارییەک نییە.', waitingHr: 'داواکارییەکانی چاوەڕوانی HR', noneWaiting: 'هیچ داواکارییەک چاوەڕوان نییە.',
      st_pending_hr: 'چاوەڕوانی HR', st_pending_director: 'HR پەسەندی کرد، چاوەڕوانی بەڕێوەبەر', st_done: 'بەڕێوەبەر پشتڕاستی کردەوە',
      st_rejected_hr: 'HR ڕەتی کردەوە', st_rejected_dir: 'بەڕێوەبەر ڕەتی کردەوە', reason: 'هۆکار:', by: 'داواکراوە لەلایەن {name}',
      viewPaper: 'بینینی فۆڕم', hidePaper: 'شاردنەوەی فۆڕم', approve: 'پەسەندکردن', reject: 'ڕەتکردنەوە', rejectGo: 'داواکارییەکە ڕەت بکەوە', back: 'گەڕانەوە', whyPh: 'بۆچی؟ بەڕێوەبەری ڕاستەوخۆ ئەمە دەبینێت.',
      cfApprove: 'مۆڵەتی {name} پەسەند بکرێت و بنێردرێت بۆ بەڕێوەبەر؟', approved: 'پەسەندکرا و نێردرا بۆ بەڕێوەبەر.', rejected: 'ڕەتکرایەوە. بەڕێوەبەری ڕاستەوخۆ هۆکارەکە دەبینێت.',
      alerts: 'کاتێک داواکارییەک دێت، ئاگادارکردنەوە لەم ئامێرە وەربگرە.', allow: 'ڕێگەدان بە ئاگادارکردنەوە', halfDay: 'نیو ڕۆژ', nDays: '{n} ڕۆژ', oneDay: '1 ڕۆژ', nHours: '{n} کاتژمێر', oneHour: '1 کاتژمێر',
      err_not_on_list: 'هەژمارەکەت لە لیستی کارمەندان نییە، بۆیە کارمەندەکانت پیشان نادرێن. پرسیار لە HR بکە.',
      err_missing_signature: 'واژۆی ئەلیکترۆنیت هێشتا لەم هەژمارەدا نییە. داوا لە ئەدمین بکە بایبکات.',
      err_bad_start: 'بەرواری دەستپێک هەڵبژێرە.', err_bad_end: 'بەرواری کۆتایی هەڵبژێرە.', err_end_before_start: 'بەرواری کۆتایی پێش بەرواری دەستپێکە.',
      err_bad_days: 'بەروارەکان تەنها {n} ڕۆژن، بەڵام زیاترت داوا کردووە. بەرواری کۆتایی یان ژمارەی ڕۆژەکان بگۆڕە.', err_no_full: 'ژمارەی ڕۆژی تەواو بنووسە (1 یان زیاتر)، یان لە سەرەوە نیو ڕۆژ یان کاتژمێر هەڵبژێرە.', err_bad_part: 'بەیانی یان دوای نیوەڕۆ هەڵبژێرە.', err_bad_hours: 'ژمارەی کاتژمێرەکان هەڵبژێرە.',
      extra: 'لەگەڵ بەشێک لە ڕۆژێک؟', ex_none: 'نەخێر', ex_half: 'نیو ڕۆژ', ex_hours: 'کاتژمێر', whichHalf: 'کام نیوەی ڕۆژ؟', am: 'بەیانی', pm: 'دوای نیوەڕۆ', total: 'کۆی گشتی: {n}', oneHalfDay: '1.5 ڕۆژ', dayHours: '{d} و {h}', err_bad_other: 'جۆری مۆڵەتەکە بنووسە.', err_missing_reason: 'هۆکاری ڕەتکردنەوە بنووسە.',
      err_bad_status: 'پێشتر بڕیار لەسەر ئەم داواکارییە دراوە.', err_not_your_team: 'تەنها بۆ خۆت و کارمەندەکانت دەتوانیت داوای مۆڵەت بکەیت.'
    }
  };
  function lang() {
    var f = fn('hrFieldLang');
    var l = '';
    try { l = f ? String(f() || '') : ''; } catch (e) {}
    return STR[l] ? l : 'en';
  }
  function T(key, params, fallback) {
    var s = STR[lang()][key];
    if (s == null) s = STR.en[key];
    if (s == null) s = fallback != null ? fallback : key;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return params && params[k] != null ? params[k] : m; });
  }
  function typeText(t) { var f = fn('hrLeaveTypeText_'); return f ? f(t) : t; }
  function tabName() { return T(role('hrIsHrStaff_') ? 'tabHr' : 'tabLine'); }

  /* ---------- dates ---------- */
  function niceDate(iso) {
    var p = String(iso || '').slice(0, 10).split('-');
    if (p.length !== 3) return String(iso || '');
    if (lang() !== 'en') return Number(p[2]) + '/' + Number(p[1]) + '/' + p[0];
    return Number(p[2]) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p[1]) - 1] + ' ' + p[0];
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
  }
  function span(a, b) {
    var x = Date.parse(a + 'T00:00:00Z'), y = Date.parse(b + 'T00:00:00Z');
    return isNaN(x) || isNaN(y) ? 0 : Math.round((y - x) / 86400000) + 1;
  }
  function dayText(n) { n = Number(n); return n === 1 ? T('oneDay') : n === 1.5 ? T('oneHalfDay') : T('nDays', { n: n }); }
  function hourText(n) { return Number(n) === 1 ? T('oneHour') : T('nHours', { n: Number(n) }); }
  /* The box on the paper is English; this shows the same amount in the user's language. */
  function amountText(daysOut) {
    var s = String(daysOut || '');
    var part = /morning/.test(s) ? ' (' + T('am') + ')' : /afternoon/.test(s) ? ' (' + T('pm') + ')' : '';
    if (/^half/i.test(s)) return T('halfDay') + part;
    var m = s.match(/(\d+) days? (?:and )?([\d.]+) hours?/);
    if (m) return T('dayHours', { d: dayText(m[1]), h: hourText(m[2]) });
    m = s.match(/([\d.]+) hours?/);
    if (m) return hourText(m[1]);
    m = s.match(/^[\d.]+/);
    return m ? dayText(m[0]) + part : s;
  }
  /* What the form asks for, in the same words as amountText. */
  function formAmount(f) {
    var part = f.part ? ' (' + T(f.part) + ')' : '';
    if (f.unit === 'half') return T('halfDay') + part;
    if (f.unit === 'hours') return hourText(f.hours);
    var n = Number(f.days) || 0;
    if (f.extra === 'half') return dayText(n + 0.5) + part;
    if (f.extra === 'hours') return T('dayHours', { d: dayText(n), h: hourText(f.hours) });
    return dayText(n);
  }
  function addDay(iso) { return new Date(Date.parse(iso + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10); }
  /* Full days follow the dates; the half day or hours use one of the dates. */
  function fitDays(f) {
    if (!f.startDate || !f.endDate) return;
    var room = f.extra === 'none' ? 0 : 1;
    if (room && span(f.startDate, f.endDate) === 1) f.endDate = addDay(f.startDate);
    var n = span(f.startDate, f.endDate);
    if (n > 0) f.days = String(n - room);
  }
  function whenText(r) {
    var a = niceDate(r.startDate);
    return r.endDate && r.endDate !== r.startDate ? a + ' – ' + niceDate(r.endDate) : a;
  }

  /* ---------- styles ---------- */
  (function style() {
    if (document.getElementById('hrLeaveAskStyle')) return;
    var P = '#' + PANE_ID + ' ';
    var s = document.createElement('style');
    s.id = 'hrLeaveAskStyle';
    s.textContent =
      P + '.la-card{border:1px solid #eadbe4;border-radius:14px;background:#fff;color:#222;padding:14px;margin:0 0 12px}' +
      P + '.la-card h3{margin:0 0 10px;font-size:16px;color:#3b0a2c}' +
      P + '.la-person{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;' +
      'padding:10px 12px;border:1px solid #eee;border-radius:10px;background:#faf8f9;margin-bottom:6px}' +
      P + '.la-person.on{border-color:#8d015d;background:#fbf2f7;border-radius:10px 10px 0 0;margin-bottom:0}' +
      P + '.la-person:focus-visible,' + P + '.la-btn:focus-visible,' + P + '.la-seg button:focus-visible{outline:2px solid #8d015d;outline-offset:2px}' +
      P + '.la-person small{display:block;color:#666;font-size:12px;margin-top:2px}' +
      P + '.la-plus{color:#8d015d;font-weight:700;font-size:20px;line-height:1}' +
      P + '.la-form{border:1px solid #8d015d;border-top:0;border-radius:0 0 10px 10px;margin:0 0 8px;padding:14px 12px 12px;background:#fff}' +
      P + '.la-form label,' + P + '.la-lab{display:block;font-size:13px;font-weight:600;color:#444;margin:0 0 10px}' +
      P + '.la-in{display:block;width:100%;box-sizing:border-box;margin-top:4px;padding:10px 12px;border:1px solid #ccc;border-radius:10px;font:inherit;font-size:16px;font-weight:400;background:#fff;color:#222}' +
      P + 'select.la-in{appearance:auto;-webkit-appearance:auto;height:46px}' + P + 'input[type=date].la-in{appearance:none;-webkit-appearance:none;padding:10px 8px;font-size:15px;min-width:0;max-width:100%;min-height:46px}' +
      P + '.la-two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 10px}' + '@media (max-width:480px){' + P + '.la-two{grid-template-columns:minmax(0,1fr)}}' +
      P + '.la-total{font-weight:700;color:#3b0a2c;margin:0 0 6px}' +
      P + '.la-hint{font-size:12px;color:#666;margin:-6px 0 10px}' +
      P + '.la-seg{display:flex;border:1px solid #ccc;border-radius:10px;overflow:hidden;margin-top:4px}' +
      P + '.la-seg button{all:unset;box-sizing:border-box;flex:1;cursor:pointer;padding:10px 6px;text-align:center;font-weight:600;color:#555}' +
      P + '.la-seg button.on{background:#8d015d;color:#fff}' +
      P + '.la-acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}' +
      P + '.la-btn{all:unset;box-sizing:border-box;cursor:pointer;padding:10px 16px;border-radius:10px;font-weight:600;text-align:center;border:1px solid #ccc;background:#fff;color:#333}' +
      P + '.la-btn[disabled]{opacity:.5;pointer-events:none}' +
      P + '.la-btn.pri{background:#8d015d;border-color:#8d015d;color:#fff}' +
      P + '.la-btn.ok{background:#16794a;border-color:#16794a;color:#fff}' +
      P + '.la-btn.no{border-color:#c0392b;color:#c0392b}' + P + '.la-btn.grow{flex:1}' +
      P + '.la-req{border:1px solid #eee;border-inline-start:5px solid #e0a100;border-radius:12px;padding:12px;margin-bottom:10px;background:#fff}' +
      P + '.la-req.done{border-inline-start-color:#16794a}' + P + '.la-req.director{border-inline-start-color:#185fa5}' + P + '.la-req.no{border-inline-start-color:#c0392b}' +
      P + '.la-top{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 8px;align-items:flex-start}' +
      P + '.la-name{font-weight:700}' + P + '.la-sub{font-size:12px;color:#666;margin-top:2px}' +
      P + '.la-main{font-size:16px;font-weight:700;color:#3b0a2c;margin:8px 0 2px}' + P + '.la-line{font-size:13px;color:#555;margin-top:4px}' +
      P + '.la-badge{font-size:12px;font-weight:700;padding:4px 9px;border-radius:999px;background:#fff4d6;color:#7a5600}' +
      P + '.done .la-badge{background:#e3f5ec;color:#16794a}' + P + '.director .la-badge{background:#e6effa;color:#185fa5}' + P + '.no .la-badge{background:#fde8e6;color:#b03024}' +
      P + '.la-msg{margin:8px 0;font-size:14px;color:#c0392b}' + P + '.la-msg.ok{color:#16794a}' +
      P + '.la-paper{overflow:auto;margin-top:10px;border:1px solid #ddd;border-radius:8px;background:#f3f3f3;padding:8px}' +
      '#' + BTN_ID + ' .la-count{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;' +
      'border-radius:999px;background:#c0392b;color:#fff;font-size:11px;font-weight:700;margin-inline-start:6px;box-sizing:border-box}' +
      '#' + BTN_ID + ' .la-count[hidden]{display:none}' +
      'body.la-first #tabBtnList{display:none!important}' +
      '@media (max-width:900px){body.la-first.hr-field-nav .hr-nav-sub,body.la-first.hr-field-nav .hr-nav-sub[hidden]{flex:1 1 0%}' +
      'body.la-first.hr-field-nav #' + BTN_ID + '{position:relative}' +
      'body.la-first.hr-field-nav #' + BTN_ID + ' .la-count{position:absolute;top:2px;inset-inline-end:6px;margin:0}}';
    document.head.appendChild(s);
  })();

  /* ---------- menu button + page ---------- */
  var ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">' +
    '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M8 2v4M16 2v4M3 10h18M12 13v5M9.5 15.5h5"/></svg>';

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
      btn.innerHTML = '<span class="nav-icon">' + ICON + '</span><span class="lbl"></span><span class="la-count" hidden></span>';
      btn.addEventListener('click', open);
      var before = document.getElementById('tabBtnTeam');
      if (before && before.parentNode === nav) nav.insertBefore(btn, before);
      else nav.appendChild(btn);
    }
    if (!document.getElementById(PANE_ID)) {
      var pane = document.createElement('div');
      pane.id = PANE_ID;
      pane.className = 'tab-content';
      pane.innerHTML = '<div class="form-section"><h2 class="la-title"></h2><div id="hrLeaveAskHost"></div></div>';
      main.appendChild(pane);
    }
    return true;
  }

  var _label = '';
  function syncNav() {
    if (!ensureDom()) return;
    var btn = document.getElementById(BTN_ID);
    var pane = document.getElementById(PANE_ID);
    var want = canSee() ? '' : 'none';
    if (btn.style.display !== want) btn.style.display = want;
    if (want === 'none') pane.classList.remove('active');
    syncField(btn);
    var key = lang() + '|' + tabName();
    if (key === _label) return;
    _label = key;
    btn.querySelector('.lbl').textContent = tabName();
    pane.querySelector('.la-title').textContent = tabName();
    if (_s.data) render();
  }

  /* ---------- managers and employees: first tab, papers to sign, Archive ---------- */
  var _showList = false; // the old list is open only to sign papers
  var _signN = 0;
  function rowsOf() { return Array.isArray(window._hrRows) ? window._hrRows : []; }
  function toSign() {
    var f = fn('hrPaperList_');
    try { return f && isField() ? f().length : 0; } catch (e) { return 0; }
  }
  function paneOn(id) { var el = document.getElementById(id); return !!(el && el.classList.contains('active')); }
  function syncField(btn) {
    var on = isField();
    document.body.classList.toggle('la-first', on);
    if (!on) return;
    hookField();
    var nav = btn.parentNode;
    if (nav.firstElementChild !== btn) nav.insertBefore(btn, nav.firstElementChild);
    if (paneOn('list') && !_showList && !window._hrListEditing) open();
    var n = toSign();
    if (n !== _signN) {
      _signN = n;
      badge();
      if (isActive() && !_s.open && !_s.busy) render();
    }
    syncArchive();
  }

  /* Where a paper is now: the filter value, and the words on its card. */
  function placeOf(r) {
    var s = String(r.status || '');
    if (s === 'pending_line') return 'line';
    if (s === 'pending_director') return 'director';
    if (s === 'rejected') return 'no';
    return s === 'completed' || s === 'processed' || s === 'director_approved' ? 'confirmed' : 'hr';
  }
  /* Requests the normal list does not have yet, because HR has not answered them. */
  function onlyMine() {
    var have = {};
    rowsOf().forEach(function (r) { have[String(r.id)] = true; });
    return ((_s.data && _s.data.mine) || []).filter(function (r) { return !have[String(r.id)]; });
  }
  function archiveRows() {
    var signed = fn('hrUserSignedPaper_'), at = fn('hrUserSignedAt_');
    var want = (document.getElementById('hrSignedFilter') || {}).value || '';
    var q = String((document.getElementById('hrSignedSearch') || {}).value || '').trim().toLowerCase();
    var day = function (r) { return String(r.createdAt || at(r) || r.updatedAt || ''); };
    return onlyMine().concat(rowsOf().filter(signed)).filter(function (r) {
      if (want && placeOf(r) !== want) return false;
      return !q || [r.num, r.empName, r.empCode, r.empDepartment, r.empJobTitle, r.leaveType, typeText(r.leaveType), r.daysOut, r.replacement,
        window.hrSignedDirectorState_(r).label].join(' ').toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) { return (Number(b.num) || 0) - (Number(a.num) || 0) || (day(a) < day(b) ? 1 : -1); });
  }
  var _archKey = '';
  function syncArchive() {
    var sel = document.getElementById('hrSignedFilter');
    if (!sel || _archKey === lang()) return;
    _archKey = lang();
    var keep = sel.value;
    sel.innerHTML = '<option value=""></option><option value="hr">' + esc(T('w_hr')) + '</option><option value="line">' + esc(T('w_line')) +
      '</option><option value="director">' + esc(T('w_director')) + '</option><option value="confirmed">' + esc(T('st_done')) + '</option><option value="no">' + esc(T('w_no')) + '</option>';
    sel.options[0].textContent = window.hrT ? window.hrT('all', 'All') : 'All';
    sel.value = keep;
    if (sel.selectedIndex < 0) sel.value = '';
    var help = document.querySelector('#signed .hr-tab-help');
    if (help) { help.removeAttribute('data-hr-i18n-html'); help.textContent = T('archHelp'); }
    drawArchive();
  }
  function drawArchive() { var f = fn('hrRenderSignedTable_'); if (f && isField()) f(); }

  /* The leave page file is locked, so its functions are wrapped here. Everyone else gets the original. */
  var _hooked = false;
  function hookField() {
    if (_hooked || !fn('hrSwitchTab_') || !fn('hrRenderSignedTable_') || !fn('hrSignedRows_') || !fn('hrSignedDirectorState_')) return;
    _hooked = true;
    var go = window.hrSwitchTab_, rows = window.hrSignedRows_, state = window.hrSignedDirectorState_, draw = window.hrRenderSignedTable_;
    window.hrSwitchTab_ = function (ev, tab) {
      if (isField()) {
        if (tab === 'list' && !_showList) { open(); return; }
        if (tab !== 'list') _showList = false;
        if (tab === 'signed') load(true);
      }
      return go.apply(this, arguments);
    };
    window.hrSignedRows_ = function () { return isField() ? archiveRows() : rows.apply(this, arguments); };
    window.hrSignedDirectorState_ = function (r) {
      if (!isField()) return state.apply(this, arguments);
      var p = placeOf(r);
      if (p === 'confirmed') return { id: 'confirmed', label: T('st_done'), badge: 'completed' };
      if (p === 'no') return { id: 'rejected', label: T(r.directorStatus === 'rejected' ? 'w_rej_dir' : 'w_rej_hr'), badge: 'rejected' };
      return { id: 'pending', label: T('w_' + p), badge: p === 'hr' ? 'submitted' : 'pending_' + p };
    };
    window.hrRenderSignedTable_ = function () {
      var out = draw.apply(this, arguments);
      if (!isField()) return out;
      var host = document.getElementById('hrSignedHost');
      if (!host) return out;
      var list = archiveRows();
      var inList = {};
      rowsOf().forEach(function (r) { inList[String(r.id)] = true; });
      host.querySelectorAll('.hr-signed-card').forEach(function (card, i) {
        var r = list[i];
        if (!r) return;
        // Not approved by HR yet: there is no paper to open or print.
        var acts = card.querySelector('.hr-row-acts');
        if (acts && !inList[String(r.id)]) acts.remove();
        if (r.status === 'rejected' && r.hrComment) {
          var p = document.createElement('p');
          p.style.cssText = 'margin:8px 0 0;font-size:14px;color:#b03024';
          p.textContent = T('reason') + ' ' + r.hrComment;
          card.appendChild(p);
        }
      });
      var none = host.querySelector('.hr-stage-empty');
      if (none) none.textContent = (document.getElementById('hrSignedFilter') || {}).value || (document.getElementById('hrSignedSearch') || {}).value ? T('noMatch') : T('archEmpty');
      return out;
    };
    drawArchive();
  }
  function signCard() {
    if (!isField() || !_signN) return '';
    return '<div class="la-card" style="border-color:#e0a100"><h3>' + esc(T('toSign', { n: _signN })) + '</h3><p class="la-line" style="margin:0 0 10px">' + esc(T('toSignHint')) +
      '</p><button type="button" class="la-btn pri" data-la="signList">' + esc(T('openPapers')) + '</button></div>';
  }

  function isActive() {
    var pane = document.getElementById(PANE_ID);
    return !!(pane && pane.classList.contains('active'));
  }

  function open() {
    if (!canSee()) return;
    // Leave the paper editor first, so the form goes back to its own page.
    var stop = fn('hrSetListEditing_');
    try { if (stop && window._hrListEditing) stop(false); } catch (e) {}
    document.querySelectorAll('.tab-content, .tab-btn').forEach(function (el) { el.classList.remove('active'); });
    document.getElementById(PANE_ID).classList.add('active');
    document.getElementById(BTN_ID).classList.add('active');
    try { window.scrollTo(0, 0); } catch (e) {}
    _s.msg = '';
    _showList = false;
    load();
  }

  /* ---------- data ---------- */
  function api(body) {
    body.token = token();
    var f = fn('fetchJSONRetry');
    if (!f) return Promise.reject(new Error(T('wrong')));
    return f(body, 1, 45000).then(function (d) {
      if (!d || d.ok === false) {
        var e = new Error(T('err_' + ((d && d.error) || ''), null, (d && d.message) || T('wrong')));
        e.code = d && d.error;
        throw e;
      }
      return d;
    });
  }

  function load(quiet) {
    if (_s.loading) return;
    _s.loading = true;
    if (!quiet) render();
    api({ action: 'listHrLineRequests' }).then(function (d) {
      _s.data = d;
      if (_s.paper === null && (d.waiting || []).length) _s.paper = d.waiting[0].id;
    }).catch(function (err) {
      if (!quiet) { _s.msg = err.message || T('loadFail'); _s.msgOk = false; }
    }).then(function () {
      _s.loading = false;
      if (!quiet) render();
      badge();
      drawArchive();
    });
  }

  function badge() {
    var el = document.querySelector('#' + BTN_ID + ' .la-count');
    if (!el) return;
    var n = isField() ? _signN : ((_s.data && _s.data.waiting) || []).length;
    el.textContent = n > 99 ? '99+' : String(n);
    el.hidden = !n;
  }

  /* ---------- drawing ---------- */
  function render() {
    var host = document.getElementById('hrLeaveAskHost');
    if (!host) return;
    var msg = _s.msg ? '<p class="la-msg' + (_s.msgOk ? ' ok' : '') + '" role="status">' + esc(_s.msg) + '</p>' : '';
    if (!_s.data) {
      host.innerHTML = _s.loading ? '<p>' + esc(T('loading')) + '</p>'
        : msg + '<button type="button" class="la-btn" data-la="reload">' + esc(T('tryAgain')) + '</button>';
      return;
    }
    var d = _s.data;
    var h = '';
    // On a phone the top of the page is out of sight: an error is shown next to the button that was pressed.
    var near = !_s.msgOk && (_s.open || _s.reject);
    _s.near = near ? msg : '';
    if (near) msg = '';
    h += '<p class="hr-tab-help">' + esc(T(d.isStaff ? 'helpHr' : d.isLine ? 'helpLine' : 'helpOwn')) + '</p>';
    if (d.isStaff || !d.isLine) h += alertBar(d.isStaff ? 'alerts' : 'alertsOwn');
    h += msg;
    h += signCard();
    if (d.isStaff) h += hrCard(d);
    if (d.canRequest) {
      if (!d.onList) h += '<p class="la-msg">' + esc(T('err_not_on_list')) + '</p>';
      else if (!d.hasSignature) h += '<p class="la-msg">' + esc(T('err_missing_signature')) + '</p>';
      else {
        if (d.self) h += '<div class="la-card"><h3>' + esc(T('myLeave')) + '</h3>' + personRow(d, d.self) + '</div>';
        if (d.isLine && (!d.isStaff || (d.people || []).length)) h += askCard(d);
      }
      if (!isField() && (d.mine || []).length) h += mineCard(d); // managers and employees: in Archive
    }
    host.innerHTML = h;
    drawPaper();
  }

  function askCard(d) {
    var people = d.people || [];
    var h = '<div class="la-card"><h3>' + esc(T('myEmployees')) + '</h3>';
    if (!people.length) return h + '<p>' + esc(T('noPeople')) + '</p></div>';
    if (people.length > 8) {
      h += '<input type="search" class="la-in la-search" style="margin-bottom:8px" data-la-in="search" aria-label="' + esc(T('searchPh')) + '" placeholder="' + esc(T('searchPh')) + '" value="' + esc(_s.search) + '" autocomplete="off">';
    }
    var q = _s.search.trim().toLowerCase();
    var shown = people.filter(function (p) { return !q || (p.name + ' ' + p.code + ' ' + p.job).toLowerCase().indexOf(q) !== -1; });
    if (!shown.length) h += '<p>' + esc(T('noMatch')) + '</p>';
    shown.forEach(function (p) { h += personRow(d, p); });
    return h + '</div>';
  }

  function personRow(d, p) {
    var h = '';
    var on = _s.open === p.code;
    var left = p.daysBalance == null ? '' : T('daysLeft', { n: typeof window.hrDaysWords === 'function' ? window.hrDaysWords(p.daysBalance) : p.daysBalance });
    h += '<button type="button" class="la-person' + (on ? ' on' : '') + '" aria-expanded="' + on + '" data-la="pick" data-code="' + esc(p.code) + '"><span><strong>' + esc(p.name) + '</strong><small>' +
      esc([p.code, p.job, left].filter(Boolean).join(' · ')) + '</small></span><span class="la-plus">' + (on ? '−' : '+') + '</span></button>';
    if (on) h += askForm(d);
    return h;
  }

  function askForm(d) {
    var f = _s.form;
    var date = function (key, label, min) {
      return '<label>' + esc(T(label)) + '<input type="date" class="la-in" data-la-in="' + key + '" value="' + esc(f[key]) + '"' + (min ? ' min="' + esc(min) + '"' : '') + '></label>';
    };
    var h = '<div class="la-form"><label>' + esc(T('type')) + '<select class="la-in" data-la-in="leaveType">' + (d.leaveTypes || []).map(function (t) {
      return '<option value="' + esc(t) + '"' + (t === f.leaveType ? ' selected' : '') + '>' + esc(typeText(t)) + '</option>';
    }).join('') + '</select></label>';
    if (f.leaveType === 'Other') h += '<label>' + esc(T('other')) + '<input class="la-in" maxlength="80" data-la-in="leaveOther" value="' + esc(f.leaveOther) + '"></label>';
    var seg = function (label, what, opts, now) {
      return '<div class="la-lab">' + esc(T(label)) + '<div class="la-seg">' + opts.map(function (o) {
        return '<button type="button" data-la="' + what + '" data-u="' + o[0] + '" aria-pressed="' + (now === o[0]) + '" class="' + (now === o[0] ? 'on' : '') + '">' + esc(T(o[1])) + '</button>';
      }).join('') + '</div></div>';
    };
    var half = seg('whichHalf', 'part', [['am', 'am'], ['pm', 'pm']], f.part);
    var hours = '<label>' + esc(T('hours')) + '<select class="la-in" data-la-in="hours">' + HOURS.map(function (n) {
      return '<option' + (String(n) === String(f.hours) ? ' selected' : '') + '>' + n + '</option>';
    }).join('') + '</select></label><p class="la-hint">' + esc(T('hoursHint')) + '</p>';
    h += seg('howLong', 'unit', [['days', 'unit_days'], ['half', 'unit_half'], ['hours', 'unit_hours']], f.unit);
    if (f.unit === 'days') {
      h += '<div class="la-two">' + date('startDate', 'from') + date('endDate', 'to', f.startDate) + '</div>' +
        '<label>' + esc(T('days')) + '<input type="number" class="la-in" min="1" step="0.5" inputmode="decimal" data-la-in="days" value="' + esc(f.days) + '"></label>' +
        '<p class="la-hint">' + esc(T('daysHint')) + '</p>' +
        seg('extra', 'extra', [['none', 'ex_none'], ['half', 'ex_half'], ['hours', 'ex_hours']], f.extra) +
        (f.extra === 'half' ? half : f.extra === 'hours' ? hours : '') +
        '<p class="la-total" role="status">' + esc(T('total', { n: formAmount(f) })) + '</p>';
    } else {
      h += date('startDate', 'date') + (f.unit === 'half' ? half : hours);
    }
    return h + (_s.reject ? '' : _s.near) + '<div class="la-acts"><button type="button" class="la-btn pri grow" data-la="send"' + (_s.busy ? ' disabled' : '') + '>' + esc(T(_s.busy ? 'sending' : 'send')) + '</button>' +
      '<button type="button" class="la-btn" data-la="close">' + esc(T('cancel')) + '</button></div></div>';
  }

  function isOwn(r) { var e = r.entitlements; return !!(e && e.__lineReq && e.__lineReq.self); }
  function stateOf(r) {
    if (r.status === 'pending_hr') return ['', 'st_pending_hr'];
    if (r.status === 'pending_line') return ['director', 'st_pending_line'];
    if (r.status === 'pending_director') return ['director', 'st_pending_director'];
    if (r.status === 'rejected') return ['no', r.directorStatus === 'rejected' ? 'st_rejected_dir' : 'st_rejected_hr'];
    return ['done', 'st_done'];
  }
  function reqTop(r) {
    var st = stateOf(r);
    return '<div class="la-req ' + st[0] + '"><div class="la-top"><div><div class="la-name">' + esc(r.empName) + '</div><div class="la-sub">' +
      esc(['#' + r.num, r.empCode, r.empJobTitle].filter(Boolean).join(' · ')) + '</div></div><span class="la-badge">' + esc(T(st[1])) + '</span></div>' +
      '<div class="la-main"><bdi>' + esc(r.leaveType === 'Other' && r.leaveOther ? r.leaveOther : typeText(r.leaveType)) + '</bdi> · <bdi>' + esc(amountText(r.daysOut)) + '</bdi></div>' +
      '<div class="la-line">' + esc(whenText(r)) + '</div>';
  }

  function mineCard(d) {
    var h = '<div class="la-card"><h3>' + esc(T('myRequests')) + '</h3>';
    if (!(d.mine || []).length) return h + '<p>' + esc(T('none')) + '</p></div>';
    d.mine.forEach(function (r) {
      h += reqTop(r);
      if (r.status === 'rejected' && r.hrComment) h += '<div class="la-line"><strong>' + esc(T('reason')) + '</strong> ' + esc(r.hrComment) + '</div>';
      h += '</div>';
    });
    return h + '</div>';
  }

  function hrCard(d) {
    var h = '<div class="la-card"><h3>' + esc(T('waitingHr')) + '</h3>';
    if (!(d.waiting || []).length) return h + '<p>' + esc(T('noneWaiting')) + '</p></div>';
    var dis = _s.busy ? ' disabled' : '';
    d.waiting.forEach(function (r) {
      var id = ' data-id="' + esc(r.id) + '"';
      var shown = _s.paper === r.id;
      h += reqTop(r) + (isOwn(r) ? '<div class="la-line"><strong>' + esc(T('ownLeave')) + '</strong></div>' + (r.nextLine ? '<div class="la-line">' + esc(T('nextLine', { mgr: r.nextLine })) + '</div>' : '')
        : '<div class="la-line">' + esc(T('by', { name: r.lineManagerName })) + '</div>');
      if (_s.reject && _s.reject.id === r.id) {
        h += '<textarea class="la-in" style="margin-top:10px" rows="2" maxlength="300" data-la-in="reason" aria-label="' + esc(T('whyPh')) + '" placeholder="' + esc(T('whyPh')) + '">' + esc(_s.reject.reason) + '</textarea>' + _s.near +
          '<div class="la-acts"><button type="button" class="la-btn no grow" data-la="rejectGo"' + id + dis + '>' + esc(T('rejectGo')) + '</button>' +
          '<button type="button" class="la-btn" data-la="rejectClose"' + dis + '>' + esc(T('back')) + '</button></div>';
      } else {
        h += '<div class="la-acts"><button type="button" class="la-btn ok grow" data-la="approve"' + id + dis + '>' + esc(T('approve')) + '</button>' +
          '<button type="button" class="la-btn no grow" data-la="reject"' + id + dis + '>' + esc(T('reject')) + '</button>' +
          '<button type="button" class="la-btn" data-la="paper"' + id + '>' + esc(T(shown ? 'hidePaper' : 'viewPaper')) + '</button></div>';
      }
      if (shown) h += '<div class="la-paper" id="hrLeaveAskPaper"></div>';
      h += '</div>';
    });
    return h + '</div>';
  }

  function drawPaper() {
    var box = document.getElementById('hrLeaveAskPaper');
    var row = waitingById(_s.paper);
    var build = fn('hrBuildBakedSavedPaper_');
    if (box && row && build) box.appendChild(build(row));
  }

  /* The leave page itself asks only line managers to allow alerts: HR staff and employees do it here. */
  function canAlert() { return typeof Notification !== 'undefined' && 'PushManager' in window && !!fn('hrPushSave_'); }
  function alertBar(text) {
    if (!canAlert() || Notification.permission !== 'default') return '';
    return '<div class="la-acts" style="margin:0 0 12px;align-items:center"><span class="la-line" style="margin:0">' + esc(T(text)) + '</span>' +
      '<button type="button" class="la-btn" data-la="allow">' + esc(T('allow')) + '</button></div>';
  }

  /* ---------- actions ---------- */
  function waitingById(id) {
    return ((_s.data && _s.data.waiting) || []).filter(function (r) { return r.id === id; })[0] || null;
  }
  function newId() {
    return window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }
  function say(text, ok) { _s.msg = text; _s.msgOk = !!ok; render(); }
  function run(body, okText, after) {
    if (_s.busy) return;
    _s.busy = true;
    _s.msg = '';
    render();
    api(body).then(function (d) {
      after(d);
      _s.msg = okText;
      _s.msgOk = true;
      try { window.scrollTo(0, 0); } catch (e) {}
    }).catch(function (err) {
      _s.msg = err.message || T('wrong');
      _s.msgOk = false;
      if (err.code === 'bad_status') setTimeout(load, 0); // someone else decided it: show the latest
    }).then(function () {
      _s.busy = false;
      render();
      badge();
    });
  }
  function decided(id) {
    return function () {
      _s.data.waiting = _s.data.waiting.filter(function (r) { return r.id !== id; });
      _s.reject = null;
      _s.paper = _s.data.waiting.length ? _s.data.waiting[0].id : null;
      // The approved paper now belongs to Saved requests.
      var f = fn('hrLoad_');
      if (f) f(true);
    };
  }

  function formError(f) {
    if (f.leaveType === 'Other' && !f.leaveOther.trim()) return 'err_bad_other';
    if (!f.startDate) return 'err_bad_start';
    if (f.unit === 'half') return f.part ? '' : 'err_bad_part';
    if (f.unit === 'hours') return '';
    if (!f.endDate) return 'err_bad_end';
    var n = span(f.startDate, f.endDate);
    if (n < 1) return 'err_end_before_start';
    var days = Number(f.days);
    if (!(days >= 1) || days !== Math.round(days)) return 'err_no_full';
    if (days + (f.extra === 'none' ? 0 : 1) > n) return 'err_bad_days';
    return f.extra === 'half' && !f.part ? 'err_bad_part' : '';
  }

  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('#' + PANE_ID + ' [data-la]') : null;
    if (!t) return;
    var what = t.getAttribute('data-la');
    var id = t.getAttribute('data-id') || '';
    if (what === 'reload') { _s.msg = ''; load(); }
    else if (what === 'close') { _s.open = ''; _s.msg = ''; render(); }
    else if (what === 'pick') {
      var code = t.getAttribute('data-code');
      _s.open = _s.open === code ? '' : code;
      _s.form = { id: newId(), leaveType: 'Annual Leave', leaveOther: '', unit: 'days', extra: 'none', part: '', startDate: today(), endDate: today(), days: '1', hours: '2' };
      _s.msg = '';
      render();
    } else if (what === 'unit') { _s.form.unit = t.getAttribute('data-u'); _s.msg = ''; render(); }
    else if (what === 'part') { _s.form.part = t.getAttribute('data-u'); _s.msg = ''; render(); }
    else if (what === 'extra') {
      var had = _s.form.extra !== 'none';
      _s.form.extra = t.getAttribute('data-u');
      if (had !== (_s.form.extra !== 'none')) fitDays(_s.form);
      _s.msg = '';
      render();
    }
    else if (what === 'send') {
      var f = _s.form;
      var bad = formError(f);
      if (bad) { say(T(bad, { n: span(f.startDate, f.endDate) }), false); return; }
      var p = [_s.data.self].concat(_s.data.people).filter(function (x) { return x && x.code === _s.open; })[0];
      var len = formAmount(f);
      var when = whenText({ startDate: f.startDate, endDate: f.unit === 'days' ? f.endDate : f.startDate });
      if (!confirm(T('cfSend') + '\n\n' + p.name + '\n' + typeText(f.leaveType) + ' · ' + len + '\n' + when)) return;
      run({
        action: 'addHrLineRequest', requestId: f.id, empCode: p.code, leaveType: f.leaveType, leaveOther: f.leaveOther,
        unit: f.unit, startDate: f.startDate, endDate: f.endDate, days: f.days, hours: f.hours, extra: f.extra, part: f.part
      }, T(isField() ? 'sentArch' : 'sent'), function (d) {
        _s.open = '';
        _s.data.mine = [d.row].concat(_s.data.mine.filter(function (r) { return r.id !== d.row.id; }));
        drawArchive();
        if (_s.data.isStaff) setTimeout(load, 0);
      });
    } else if (what === 'signList') { _showList = true; window.hrSwitchTab_(null, 'list'); document.getElementById(BTN_ID).classList.add('active'); }
    else if (what === 'paper') { _s.paper = _s.paper === id ? '' : id; render(); }
    else if (what === 'approve') {
      var r = waitingById(id);
      if (r && confirm(T(r.nextLine ? 'cfApproveLine' : 'cfApprove', { name: r.empName, mgr: r.nextLine }))) {
        run({ action: 'decideHrLineRequest', id: id, decision: 'approve' }, T(r.nextLine ? 'approvedLine' : 'approved', { mgr: r.nextLine }), decided(id));
      }
    } else if (what === 'reject') { _s.reject = { id: id, reason: '' }; _s.msg = ''; render(); }
    else if (what === 'rejectClose') { _s.reject = null; _s.msg = ''; render(); }
    else if (what === 'rejectGo') {
      if (!_s.reject.reason.trim()) { say(T('err_missing_reason'), false); return; }
      run({ action: 'decideHrLineRequest', id: id, decision: 'reject', reason: _s.reject.reason }, T('rejected'), decided(id));
    } else if (what === 'allow') {
      Notification.requestPermission().then(function (perm) {
        if (perm === 'granted') fn('hrPushSave_')(true);
        render();
      });
    }
  });

  /* Typing only remembers the value (keeps the phone keyboard open); a changed date or type redraws. */
  function onInput(ev) {
    var t = ev.target;
    if (!t || !t.closest || !t.closest('#' + PANE_ID)) return;
    var k = t.getAttribute('data-la-in');
    if (!k) return;
    if (k === 'reason') { if (_s.reject) _s.reject.reason = t.value; return; }
    if (k === 'search') {
      if (ev.type !== 'input') return;
      _s.search = t.value;
      var at = t.selectionStart;
      render();
      var s = document.querySelector('#' + PANE_ID + ' .la-search');
      if (s) { s.focus(); try { s.setSelectionRange(at, at); } catch (e) {} }
      return;
    }
    if (!_s.form) return;
    _s.form[k] = t.value;
    _s.msg = ''; // the old error no longer fits what is typed
    var old = document.querySelector('#' + PANE_ID + ' .la-form .la-msg');
    if (old) old.remove();
    var total = document.querySelector('#' + PANE_ID + ' .la-total');
    if (total) total.textContent = T('total', { n: formAmount(_s.form) });
    if (ev.type !== 'change') return;
    // "2.5" typed as full days means 2 full days and a half day.
    if (k === 'days' && Number(t.value) > 1 && Number(t.value) % 1 === 0.5) {
      _s.form.days = String(Math.floor(Number(t.value)));
      _s.form.extra = 'half';
      render();
      return;
    }
    if (k === 'startDate' || k === 'endDate') {
      if (k === 'startDate' && _s.form.startDate > _s.form.endDate) _s.form.endDate = _s.form.startDate;
      fitDays(_s.form);
      render();
    } else if (k === 'leaveType') render();
  }
  document.addEventListener('input', onInput);
  document.addEventListener('change', onInput);

  /* The page's Refresh button also reloads this tab when it is open. */
  function hookRefresh() {
    var r = fn('hrRefresh_');
    if (!r || r.__la) return;
    var wrapped = function () {
      if (isActive()) load();
      else if (isField()) load(true);
      return r.apply(this, arguments);
    };
    wrapped.__la = true;
    wrapped.__hb = r.__hb; // the Bonus tab already wrapped it: do not wrap again
    window.hrRefresh_ = wrapped;
  }

  var _lastCheck = 0;
  var _pushSaved = false;
  function tick() {
    syncNav();
    hookRefresh();
    if (!canSee() || (role('hrIsLine_') && !role('hrIsHrStaff_'))) return;
    if (!_pushSaved && canAlert() && Notification.permission === 'granted') { _pushSaved = true; fn('hrPushSave_')(true); }
    if (!role('hrIsHrStaff_')) return;
    // Count on the HR button, checked now and then.
    if (!isActive() && !document.hidden && Date.now() - _lastCheck > 120000) { _lastCheck = Date.now(); load(true); }
  }
  function start() { tick(); setInterval(tick, 1000); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
