/* Corridor Penalties — phone view in English / Sorani (same language choice as the cleaning app). */
var CR_LANG_KEY = 'empire_cleaning_lang';
var CR_STRINGS = {
  en: {
    langToggle: 'کوردی', title: 'Corridor problems', back: '← Cleaning', hub: 'Hub', desk: 'Desk',
    noProject: 'No project is set for your account. Ask the admin to set it.',
    sProject: 'Project', sPlace: 'Building and floor', building: 'Building', floor: 'Floor',
    apartment: 'Apartment (only if you are sure)', pick: 'Choose…', notSure: 'I am not sure',
    sPhoto: 'Photos', takePhoto: '📷 Take photo', morePhoto: '📷 Add another photo', remove: 'Remove',
    sProblem: 'What is the problem', trash: 'Trash at the door', items: 'Things in the corridor', dirty: 'Dirty',
    sNote: 'Note (optional)', send: 'Send report', sending: 'Sending…', uploading: 'Uploading photo…',
    sent: 'Report sent. CCTV will check it.', mine: 'My reports', none: 'No reports yet', noneSub: 'Your reports will show here.',
    photoFail: 'Could not read the photo. Take it again.',
    sendFail: 'Not sent. Your photos are still here — check the internet and tap Send again.',
    st_new: 'Sent', st_seen: 'Seen by security', st_confirmed: 'Confirmed', st_no_proof: 'Closed — no proof', st_closed: 'Closed — done'
  },
  ckb: {
    langToggle: 'English', title: 'کێشەکانی کۆریدۆر', back: '← پاککردنەوە', hub: 'سەرەکی', desk: 'ئۆفیس',
    noProject: 'هیچ پرۆژەیەک بۆ هەژمارەکەت دیاری نەکراوە. داوا لە ئەدمین بکە دیاری بکات.',
    sProject: 'پرۆژە', sPlace: 'باڵەخانە و نهۆم', building: 'باڵەخانە', floor: 'نهۆم',
    apartment: 'ئەپارتمێنت (تەنها ئەگەر دڵنیایت)', pick: 'هەڵبژێرە…', notSure: 'دڵنیا نیم',
    sPhoto: 'وێنەکان', takePhoto: '📷 وێنە بگرە', morePhoto: '📷 وێنەیەکی تر زیاد بکە', remove: 'لابردن',
    sProblem: 'کێشەکە چییە', trash: 'زبڵ لەبەر دەرگا', items: 'کەلوپەل لە کۆریدۆر', dirty: 'پیسە',
    sNote: 'تێبینی (ئارەزوومەندانە)', send: 'ناردنی ڕاپۆرت', sending: 'دەنێردرێت…', uploading: 'وێنە باردەکرێت…',
    sent: 'ڕاپۆرتەکە نێردرا. کامێرا پشکنینی بۆ دەکات.', mine: 'ڕاپۆرتەکانم', none: 'هێشتا هیچ ڕاپۆرتێک نییە', noneSub: 'ڕاپۆرتەکانت لێرە دەردەکەون.',
    photoFail: 'وێنەکە نەخوێنرایەوە. دووبارە بیگرەوە.',
    sendFail: 'نەنێردرا. وێنەکانت هێشتا لێرەن — ئینتەرنێت بپشکنە و دووبارە بینێرە.',
    st_new: 'نێردرا', st_seen: 'ئاسایش بینیویەتی', st_confirmed: 'پشتڕاستکرایەوە', st_no_proof: 'داخرا — بەڵگە نییە', st_closed: 'داخرا — تەواو'
  }
};
var _crLang = 'en';
try { if (localStorage.getItem(CR_LANG_KEY) === 'ckb') _crLang = 'ckb'; } catch (e) {}
function crT_(k) { return CR_STRINGS[_crLang][k] || CR_STRINGS.en[k] || k; }
function crSetLang_(l) {
  _crLang = l === 'ckb' ? 'ckb' : 'en';
  try { localStorage.setItem(CR_LANG_KEY, _crLang); } catch (e) {}
}
