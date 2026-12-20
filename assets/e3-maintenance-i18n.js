/* E3 Maintenance — technician phone view in English / Sorani (ckb) / Arabic (ar).
   The portal (desk) always stays English: emT() returns English unless the phone view is open. */
var EM_LANGS = ['en', 'ckb', 'ar'];
var EM_LANG_KEY = 'empire_e3m_lang';
var _emLang = (function () {
  try {
    var s = localStorage.getItem(EM_LANG_KEY);
    if (EM_LANGS.indexOf(s) !== -1) return s;
  } catch (e) {}
  return 'en';
})();

var EM_STRINGS = {
  en: {
    langNext: 'کوردی', langAria: 'Switch language', refresh: 'Refresh', portal: 'Portal', logout: 'Logout',
    appTitle: 'E3 Maintenance', tabCheck: '✔ Checklist', tabTasks: '📋 Tasks',
    section: 'Section', tower: 'Tower', floor: 'Floor', checklist: 'Checklist',
    ground: 'Ground', floorN: function (p) { return 'Floor ' + p.n; },
    officeN: function (p) { return 'Office ' + p.n; }, allOffices: 'All offices', officesList: function (p) { return 'Offices ' + p.list; },
    allFloors: 'All floors', floorsList: function (p) { return 'Floors ' + p.list; },
    sec_painter: 'Painter', sec_carpenter: 'Carpenter', sec_electrical: 'Electrical', sec_plumber: 'Plumber', sec_mechanical: 'Mechanical room',
    good: 'Good', fixed: 'Fixed', problem: 'Problem',
    chooseSectionFirst: 'Choose the section first.',
    floorsMonth: function (p) { return p.n + '/' + p.total + ' floors this month'; },
    doneToday: '✓ Done today', notDone: 'Not done', friday: 'Friday',
    fridayNote: 'Today is Friday — the mechanical room check is not needed today.',
    markRestGood: '✅ Mark the rest Good', saveChecklist: 'Save checklist', saving: 'Saving…',
    photoFix: 'Photo of the fix (required)', photoOptional: 'Photo (optional)', photoBox: 'Box photo (required)',
    addPhoto: 'Add photo', uploading: 'Uploading…', uploadFailed: 'Failed — remove and try again', removePhoto: 'Remove photo',
    phFixed: 'What did you fix? (optional)', phProblem: 'What is the problem? Why can it not be fixed now? (required)', phNote: 'Note (optional)',
    stillNeeded: 'Still needed', more: function (p) { return '+' + p.n + ' more'; },
    needUploading: 'photo is uploading', needMark: 'choose Good, Fixed or Problem', needBox: 'box photo',
    needFixPhoto: 'photo of the fix', needProblem: 'write or record the problem',
    voiceRecord: 'Voice note', voiceStop: 'Stop', voiceCancel: 'Cancel', voiceDelete: 'Delete voice note', voiceNote: 'Voice note',
    voiceUploading: 'Sending the voice note…', voiceFailed: 'The voice note could not be sent. Try again.',
    voiceNoMic: 'Allow the microphone to record a voice note.', voiceNotSupported: 'This phone cannot record voice notes.',
    voiceTooShort: 'Too short. Record a little longer.',
    savedBy: function (p) { return 'Saved by ' + p.who + ' on ' + p.time + '. You can change it and save again.'; },
    savedAt: function (p) { return 'Saved today at ' + p.time + '. You can change it and save again.'; },
    boxHint: 'Take a photo of the box for each pump.',
    savedTitle: function (p) { return '✓ Saved — ' + p.where; },
    counts: function (p) { return p.good + ' good · ' + p.fixed + ' fixed · ' + p.problem + ' problem'; },
    problemsSent: 'The problems were sent to the office.',
    notSaved: 'Not saved.', answersKept: 'Your answers are still here — tap Save checklist to try again.',
    myTasks: 'My tasks', tasksTodo: 'To do', tasksDone: 'Done', noTodo: 'Nothing waiting. All jobs are done.', noDone: 'No finished jobs yet.', noTasks: 'No tasks', noTasksHint: 'Jobs the office sends to your section show here.',
    task: 'Task', st_open: 'Open', st_done: '✓ Done', st_cancelled: 'Cancelled',
    pr_urgent: 'Urgent', pr_high: 'High', pr_normal: 'Normal', pr_low: 'Low',
    where: 'Where', sent: 'Sent', priority: 'Priority', whatToDo: 'What to do', done: 'Done',
    finishJob: 'Finish the job', photoFinished: 'Photo of the finished work (required)', markDone: '✓ Mark done',
    needFinishedPhoto: 'Take a photo of the finished work.', waitUpload: 'Wait for the photo to finish uploading.',
    noInternet: 'No internet. Check your signal and tap refresh.',
    pushAsk: '🔔 Get an alert on this phone when a new task is sent to you.', pushAllow: 'Allow',
    pushHome: '🔔 For task alerts on iPhone: tap Share, then Add to Home Screen, and open E3 Maintenance from that icon.',
    pushBlocked: '🔕 Task alerts are blocked on this phone. Allow notifications for this site in the phone settings.',
    photoOnPhone: '📵 On phone', waitingShort: 'Waiting to send', waitingTitle: 'Waiting to send',
    waitingHint: 'Saved on this phone with no internet. They are sent by themselves when there is internet, or tap Send now.',
    sendNow: 'Send now', deleteWaiting: 'Delete', deleteWaitingConfirm: 'Delete this checklist from the phone? It was not sent and will be lost.',
    sendingWaiting: 'Sending…', sentWaiting: function (p) { return '✓ ' + p.n + ' checklist' + (p.n === 1 ? '' : 's') + ' sent.'; },
    savedOnPhoneTitle: function (p) { return '📵 Saved on this phone — ' + p.where; },
    savedOnPhoneText: 'No internet. It will be sent by itself when there is internet. Do not log out or clear the browser until it is sent.',
    waitingInfo: function (p) { return 'Saved on this phone at ' + p.time + ', not sent yet. You can change it and save again.'; },
    couldNotKeep: 'There is no internet and the phone could not keep it either.',
    offlineOpen: '📵 No internet — showing what this phone saved last time. You can still fill and save checklists.'
  },
  ckb: {
    langNext: 'عربي', langAria: 'گۆڕینی زمان', refresh: 'نوێکردنەوە', portal: 'پۆرتاڵ', logout: 'چوونەدەرەوە',
    appTitle: 'چاککردنەوەی E3', tabCheck: '✔ لیستی پشکنین', tabTasks: '📋 ئەرکەکان',
    section: 'بەش', tower: 'تاوەر', floor: 'نهۆم', checklist: 'لیستی پشکنین',
    ground: 'نهۆمی زەوی', floorN: function (p) { return 'نهۆمی ' + p.n; },
    officeN: function (p) { return 'نووسینگەی ' + p.n; }, allOffices: 'هەموو نووسینگەکان', officesList: function (p) { return 'نووسینگەکانی ' + p.list; },
    allFloors: 'هەموو نهۆمەکان', floorsList: function (p) { return 'نهۆمەکانی ' + p.list; },
    sec_painter: 'بۆیاخچی', sec_carpenter: 'دارتاش', sec_electrical: 'کارەبا', sec_plumber: 'بۆریچی', sec_mechanical: 'ژووری میکانیکی',
    good: 'باشە', fixed: 'چاککرا', problem: 'کێشە',
    chooseSectionFirst: 'سەرەتا بەشەکە هەڵبژێرە.',
    floorsMonth: function (p) { return p.n + '/' + p.total + ' نهۆم ئەم مانگە'; },
    doneToday: '✓ ئەمڕۆ تەواوبوو', notDone: 'تەواو نەکراوە', friday: 'هەینی',
    fridayNote: 'ئەمڕۆ هەینییە — پشکنینی ژووری میکانیکی ئەمڕۆ پێویست نییە.',
    markRestGood: '✅ ئەوانی تر بکە بە باش', saveChecklist: 'پاشەکەوتکردنی لیست', saving: 'پاشەکەوت دەکرێت…',
    photoFix: 'وێنەی چاککردنەکە (پێویستە)', photoOptional: 'وێنە (ئارەزوومەندانە)', photoBox: 'وێنەی سندوقەکە (پێویستە)',
    addPhoto: 'وێنە زیاد بکە', uploading: 'باردەکرێت…', uploadFailed: 'سەرنەکەوت — بیسڕەوە و دووبارە هەوڵبدەوە', removePhoto: 'وێنە بسڕەوە',
    phFixed: 'چیت چاککرد؟ (ئارەزوومەندانە)', phProblem: 'کێشەکە چییە؟ بۆچی ئێستا چاک ناکرێت؟ (پێویستە)', phNote: 'تێبینی (ئارەزوومەندانە)',
    stillNeeded: 'هێشتا پێویستە', more: function (p) { return '+' + p.n + ' ی تر'; },
    needUploading: 'وێنەکە باردەکرێت', needMark: 'باشە، چاککرا یان کێشە هەڵبژێرە', needBox: 'وێنەی سندوق',
    needFixPhoto: 'وێنەی چاککردن', needProblem: 'کێشەکە بنووسە یان تۆماری بکە',
    voiceRecord: 'تێبینی دەنگی', voiceStop: 'وەستان', voiceCancel: 'هەڵوەشاندنەوە', voiceDelete: 'سڕینەوەی تێبینی دەنگی', voiceNote: 'تێبینی دەنگی',
    voiceUploading: 'تێبینی دەنگی دەنێردرێت…', voiceFailed: 'تێبینی دەنگی نەنێردرا. دووبارە هەوڵ بدەرەوە.',
    voiceNoMic: 'ڕێگە بە مایکرۆفۆن بدە بۆ تۆمارکردنی تێبینی دەنگی.', voiceNotSupported: 'ئەم مۆبایلە ناتوانێت دەنگ تۆمار بکات.',
    voiceTooShort: 'زۆر کورتە. کەمێک درێژتر تۆماری بکە.',
    savedBy: function (p) { return 'لەلایەن ' + p.who + ' لە ' + p.time + ' پاشەکەوت کرا. دەتوانیت بیگۆڕیت و دووبارە پاشەکەوتی بکەیت.'; },
    savedAt: function (p) { return 'ئەمڕۆ کاتژمێر ' + p.time + ' پاشەکەوت کرا. دەتوانیت بیگۆڕیت و دووبارە پاشەکەوتی بکەیت.'; },
    boxHint: 'بۆ هەر پەمپێک وێنەی سندوقەکە بگرە.',
    savedTitle: function (p) { return '✓ پاشەکەوت کرا — ' + p.where; },
    counts: function (p) { return p.good + ' باشە · ' + p.fixed + ' چاککرا · ' + p.problem + ' کێشە'; },
    problemsSent: 'کێشەکان نێردران بۆ ئۆفیس.',
    notSaved: 'پاشەکەوت نەکرا.', answersKept: 'وەڵامەکانت هێشتا لێرەن — بۆ دووبارە هەوڵدان، پاشەکەوتکردنی لیست دابگرە.',
    myTasks: 'ئەرکەکانم', tasksTodo: 'ماوە بیکەیت', tasksDone: 'تەواوبوو', noTodo: 'هیچ کارێک چاوەڕێ ناکات. هەموو کارەکان تەواون.', noDone: 'هێشتا هیچ کارێک تەواو نەبووە.', noTasks: 'هیچ ئەرکێک نییە', noTasksHint: 'ئەو کارانەی ئۆفیس بۆ بەشەکەت دەینێرێت لێرە دەردەکەون.',
    task: 'ئەرک', st_open: 'کراوە', st_done: '✓ تەواوبوو', st_cancelled: 'هەڵوەشێنرایەوە',
    pr_urgent: 'بەپەلە', pr_high: 'بەرز', pr_normal: 'ئاسایی', pr_low: 'نزم',
    where: 'شوێن', sent: 'نێردرا', priority: 'گرنگی', whatToDo: 'چی بکرێت', done: 'تەواوبوو',
    finishJob: 'کارەکە تەواو بکە', photoFinished: 'وێنەی کارە تەواوبووەکە (پێویستە)', markDone: '✓ تەواو بوو',
    needFinishedPhoto: 'وێنەی کارە تەواوبووەکە بگرە.', waitUpload: 'چاوەڕێ بکە تا وێنەکە بار دەبێت.',
    noInternet: 'ئینتەرنێت نییە. سیگناڵەکەت بپشکنە و نوێکردنەوە دابگرە.',
    pushAsk: '🔔 کاتێک ئەرکێکی نوێت بۆ دێت، ئاگادارکردنەوە لەسەر ئەم مۆبایلە وەربگرە.', pushAllow: 'ڕێگە بدە',
    pushHome: '🔔 بۆ ئاگادارکردنەوەی ئەرک لە ئایفۆن: Share دابگرە، پاشان Add to Home Screen، و E3 Maintenance لەو ئایکۆنەوە بکەرەوە.',
    pushBlocked: '🔕 ئاگادارکردنەوەی ئەرک لەم مۆبایلە داخراوە. لە ڕێکخستنەکانی مۆبایل ڕێگە بە ئاگادارکردنەوەی ئەم ماڵپەڕە بدە.',
    photoOnPhone: '📵 لەسەر مۆبایل', waitingShort: 'چاوەڕێی ناردن', waitingTitle: 'چاوەڕێی ناردن',
    waitingHint: 'بەبێ ئینتەرنێت لەسەر ئەم مۆبایلە پاشەکەوت کراون. کاتێک ئینتەرنێت هەبوو خۆیان دەنێردرێن، یان ئێستا بنێرە دابگرە.',
    sendNow: 'ئێستا بنێرە', deleteWaiting: 'سڕینەوە', deleteWaitingConfirm: 'ئەم لیستە لە مۆبایلەکە بسڕیتەوە؟ نەنێردراوە و ون دەبێت.',
    sendingWaiting: 'دەنێردرێت…', sentWaiting: function (p) { return '✓ ' + p.n + ' لیست نێردرا.'; },
    savedOnPhoneTitle: function (p) { return '📵 لەسەر ئەم مۆبایلە پاشەکەوت کرا — ' + p.where; },
    savedOnPhoneText: 'ئینتەرنێت نییە. کاتێک ئینتەرنێت هەبوو خۆی دەنێردرێت. تا نەنێردراوە چوونەدەرەوە مەکە و براوزەر پاک مەکەرەوە.',
    waitingInfo: function (p) { return 'کاتژمێر ' + p.time + ' لەسەر ئەم مۆبایلە پاشەکەوت کرا، هێشتا نەنێردراوە. دەتوانیت بیگۆڕیت و دووبارە پاشەکەوتی بکەیت.'; },
    couldNotKeep: 'ئینتەرنێت نییە و مۆبایلەکەش نەیتوانی هەڵیبگرێت.',
    offlineOpen: '📵 ئینتەرنێت نییە — ئەوەی ئەم مۆبایلە دواجار پاشەکەوتی کرد پیشان دەدرێت. هێشتا دەتوانیت لیستەکان پڕ بکەیتەوە و پاشەکەوتیان بکەیت.'
  },
  ar: {
    langNext: 'EN', langAria: 'تغيير اللغة', refresh: 'تحديث', portal: 'البوابة', logout: 'تسجيل الخروج',
    appTitle: 'صيانة E3', tabCheck: '✔ قائمة الفحص', tabTasks: '📋 المهام',
    section: 'القسم', tower: 'البرج', floor: 'الطابق', checklist: 'قائمة الفحص',
    ground: 'الطابق الأرضي', floorN: function (p) { return 'الطابق ' + p.n; },
    officeN: function (p) { return 'المكتب ' + p.n; }, allOffices: 'جميع المكاتب', officesList: function (p) { return 'المكاتب ' + p.list; },
    allFloors: 'جميع الطوابق', floorsList: function (p) { return 'الطوابق ' + p.list; },
    sec_painter: 'صباغ', sec_carpenter: 'نجار', sec_electrical: 'كهرباء', sec_plumber: 'سباك', sec_mechanical: 'الغرفة الميكانيكية',
    good: 'سليم', fixed: 'تم الإصلاح', problem: 'مشكلة',
    chooseSectionFirst: 'اختر القسم أولاً.',
    floorsMonth: function (p) { return p.n + '/' + p.total + ' طابق هذا الشهر'; },
    doneToday: '✓ تم اليوم', notDone: 'لم يتم', friday: 'الجمعة',
    fridayNote: 'اليوم جمعة — فحص الغرفة الميكانيكية غير مطلوب اليوم.',
    markRestGood: '✅ اجعل الباقي سليم', saveChecklist: 'حفظ قائمة الفحص', saving: 'جارٍ الحفظ…',
    photoFix: 'صورة الإصلاح (مطلوبة)', photoOptional: 'صورة (اختيارية)', photoBox: 'صورة الصندوق (مطلوبة)',
    addPhoto: 'إضافة صورة', uploading: 'جارٍ الرفع…', uploadFailed: 'فشل — احذفها وحاول مرة أخرى', removePhoto: 'حذف الصورة',
    phFixed: 'ماذا أصلحت؟ (اختياري)', phProblem: 'ما المشكلة؟ لماذا لا يمكن إصلاحها الآن؟ (مطلوب)', phNote: 'ملاحظة (اختيارية)',
    stillNeeded: 'ما زال مطلوباً', more: function (p) { return '+' + p.n + ' أخرى'; },
    needUploading: 'الصورة قيد الرفع', needMark: 'اختر سليم أو تم الإصلاح أو مشكلة', needBox: 'صورة الصندوق',
    needFixPhoto: 'صورة الإصلاح', needProblem: 'اكتب المشكلة أو سجّلها',
    voiceRecord: 'ملاحظة صوتية', voiceStop: 'إيقاف', voiceCancel: 'إلغاء', voiceDelete: 'حذف الملاحظة الصوتية', voiceNote: 'ملاحظة صوتية',
    voiceUploading: 'جارٍ إرسال الملاحظة الصوتية…', voiceFailed: 'تعذّر إرسال الملاحظة الصوتية. حاول مرة أخرى.',
    voiceNoMic: 'اسمح للميكروفون بتسجيل ملاحظة صوتية.', voiceNotSupported: 'هذا الهاتف لا يستطيع تسجيل الصوت.',
    voiceTooShort: 'قصيرة جداً. سجّل لمدة أطول قليلاً.',
    savedBy: function (p) { return 'حُفظ بواسطة ' + p.who + ' في ' + p.time + '. يمكنك تعديله وحفظه مرة أخرى.'; },
    savedAt: function (p) { return 'حُفظ اليوم الساعة ' + p.time + '. يمكنك تعديله وحفظه مرة أخرى.'; },
    boxHint: 'التقط صورة الصندوق لكل مضخة.',
    savedTitle: function (p) { return '✓ تم الحفظ — ' + p.where; },
    counts: function (p) { return p.good + ' سليم · ' + p.fixed + ' تم الإصلاح · ' + p.problem + ' مشكلة'; },
    problemsSent: 'تم إرسال المشاكل إلى المكتب.',
    notSaved: 'لم يتم الحفظ.', answersKept: 'إجاباتك ما زالت هنا — اضغط حفظ قائمة الفحص للمحاولة مرة أخرى.',
    myTasks: 'مهامي', tasksTodo: 'قيد الانتظار', tasksDone: 'منجزة', noTodo: 'لا توجد أعمال بالانتظار. كل الأعمال منجزة.', noDone: 'لا توجد أعمال منجزة بعد.', noTasks: 'لا توجد مهام', noTasksHint: 'الأعمال التي يرسلها المكتب إلى قسمك تظهر هنا.',
    task: 'مهمة', st_open: 'مفتوحة', st_done: '✓ تمت', st_cancelled: 'ملغاة',
    pr_urgent: 'عاجل', pr_high: 'عالي', pr_normal: 'عادي', pr_low: 'منخفض',
    where: 'المكان', sent: 'أُرسلت', priority: 'الأولوية', whatToDo: 'المطلوب', done: 'تمت',
    finishJob: 'إنهاء العمل', photoFinished: 'صورة العمل المنجز (مطلوبة)', markDone: '✓ تم الإنجاز',
    needFinishedPhoto: 'التقط صورة للعمل المنجز.', waitUpload: 'انتظر حتى ينتهي رفع الصورة.',
    noInternet: 'لا يوجد إنترنت. تحقق من الإشارة واضغط تحديث.',
    pushAsk: '🔔 استلم تنبيهاً على هذا الهاتف عند إرسال مهمة جديدة إليك.', pushAllow: 'السماح',
    pushHome: '🔔 لتنبيهات المهام على الآيفون: اضغط مشاركة ثم إضافة إلى الشاشة الرئيسية، وافتح E3 Maintenance من تلك الأيقونة.',
    pushBlocked: '🔕 تنبيهات المهام محظورة على هذا الهاتف. اسمح بالإشعارات لهذا الموقع من إعدادات الهاتف.',
    photoOnPhone: '📵 على الهاتف', waitingShort: 'بانتظار الإرسال', waitingTitle: 'بانتظار الإرسال',
    waitingHint: 'حُفظت على هذا الهاتف بدون إنترنت. تُرسل تلقائياً عند توفر الإنترنت، أو اضغط أرسل الآن.',
    sendNow: 'أرسل الآن', deleteWaiting: 'حذف', deleteWaitingConfirm: 'حذف قائمة الفحص هذه من الهاتف؟ لم تُرسل وستضيع.',
    sendingWaiting: 'جارٍ الإرسال…', sentWaiting: function (p) { return '✓ تم إرسال ' + p.n + ' قائمة.'; },
    savedOnPhoneTitle: function (p) { return '📵 حُفظت على هذا الهاتف — ' + p.where; },
    savedOnPhoneText: 'لا يوجد إنترنت. ستُرسل تلقائياً عند توفر الإنترنت. لا تسجّل الخروج ولا تمسح بيانات المتصفح حتى تُرسل.',
    waitingInfo: function (p) { return 'حُفظت على هذا الهاتف الساعة ' + p.time + '، لم تُرسل بعد. يمكنك تعديلها وحفظها مرة أخرى.'; },
    couldNotKeep: 'لا يوجد إنترنت ولم يتمكن الهاتف من حفظها أيضاً.',
    offlineOpen: '📵 لا يوجد إنترنت — يتم عرض ما حفظه هذا الهاتف آخر مرة. ما زال بإمكانك تعبئة قوائم الفحص وحفظها.'
  }
};

/** Checklist item names. The number after "-" (WC-1) is kept as it is. English stays the saved name. */
var EM_ITEM_NAMES = {
  'WC': ['تەوالێت', 'دورة المياه'],
  'Corridor paint': ['بۆیاخی ڕاڕەو', 'طلاء الممر'],
  'Smoking area': ['شوێنی جگەرەکێشان', 'منطقة التدخين'],
  'Service entrance elevator': ['مەسعەدی دەروازەی خزمەتگوزاری', 'مصعد مدخل الخدمة'],
  'Service stairs': ['پلیکانەی خزمەتگوزاری', 'درج الخدمة'],
  'Lock water': ['قفڵی ئاو', 'قفل الماء'],
  'Garbage container': ['کۆنتەینەری خۆڵ', 'حاوية النفايات'],
  'Corridor garbage': ['خۆڵی ڕاڕەو', 'نفايات الممر'],
  'Balcony AC': ['سپلیتی باڵکۆن', 'مكيف البلكونة'],
  'AC timer': ['تایمەری سپلیت', 'مؤقت المكيف'],
  'Electric timer': ['تایمەری کارەبا', 'مؤقت الكهرباء'],
  'Service elevator': ['مەسعەدی خزمەتگوزاری', 'مصعد الخدمة'],
  'Balcony': ['باڵکۆن', 'البلكونة'],
  'Toilet': ['تەوالێت', 'المرحاض'],
  'Basement': ['ژێرزەمین', 'السرداب'],
  'Water room': ['ژووری ئاو', 'غرفة المياه'],
  'Garbage room': ['ژووری خۆڵ', 'غرفة النفايات'],
  'Electric room': ['ژووری کارەبا', 'غرفة الكهرباء'],
  'Stairs': ['پلیکانە', 'الدرج'],
  'Corridors': ['ڕاڕەوەکان', 'الممرات'],
  'WC men': ['تەوالێتی پیاوان', 'دورة مياه الرجال'],
  'WC women': ['تەوالێتی ئافرەتان', 'دورة مياه النساء'],
  'Outdoor': ['دەرەوە', 'الخارج'],
  'Lighting': ['ڕووناکی', 'الإنارة'],
  'Switch plug lighting': ['سویچ و پلاکی ڕووناکی', 'مفاتيح ومقابس الإنارة'],
  'Switch plug': ['سویچ و پلاک', 'المفاتيح والمقابس'],
  'Fan': ['پانکە', 'المروحة'],
  'Flush tank': ['سیفۆن', 'خزان السيفون'],
  'Toilet seat cover': ['سەرپۆشی کورسی تەوالێت', 'غطاء مقعد المرحاض'],
  'Hand bidet sprayer': ['شەتافە', 'الشطاف'],
  'Sink': ['مەغسەلە', 'المغسلة'],
  'Stone vanity top': ['بەردی سەر مەغسەلە', 'سطح المغسلة الحجري'],
  'Faucet': ['حەنەفیە', 'الحنفية'],
  'Soap holder': ['جێ سابوون', 'حامل الصابون'],
  'Toilet paper holder': ['جێ کاغەزی تەوالێت', 'حامل ورق التواليت'],
  'Toilet bowl (WC pan)': ['کورسی تەوالێت', 'كرسي المرحاض'],
  'Angle valve': ['سەمامی زاویە', 'محبس الزاوية'],
  'Submersible pump': ['پەمپی نوقمبوو', 'مضخة غاطسة'],
  'Electric submersible pump': ['پەمپی نوقمبووی کارەبایی', 'مضخة غاطسة كهربائية']
};

function emPhoneLang_() { return (typeof _emMode !== 'undefined' && _emMode === 'phone') ? _emLang : 'en'; }
function emIsRtl_() { return emPhoneLang_() !== 'en'; }

function emT(key, params) {
  var pack = EM_STRINGS[emPhoneLang_()] || EM_STRINGS.en;
  var v = pack[key];
  if (v == null) v = EM_STRINGS.en[key];
  if (typeof v === 'function') return v(params || {});
  return v != null ? String(v) : key;
}

/** "WC-1" → "تەوالێت-1" in Kurdish. English (or an unknown name) stays as it is. */
function emItemName_(label) {
  var lang = emPhoneLang_();
  if (lang === 'en') return label;
  var m = /^(.*?)-(\d+)$/.exec(label);
  var base = m ? m[1] : label;
  var t = EM_ITEM_NAMES[base];
  if (!t) return label;
  return t[lang === 'ckb' ? 0 : 1] + (m ? '-' + m[2] : '');
}
