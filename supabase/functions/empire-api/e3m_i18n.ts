// E3 Maintenance: words for task alerts in the phone's language (en / ckb / ar).
// Checklist item names are a copy of EM_ITEM_NAMES in assets/e3-maintenance-i18n.js — keep the two in step.
export type AlertLang = "en" | "ckb" | "ar";

export const E3M_ITEM_NAMES: Record<string, [string, string]> = {
  "WC": [
    "تەوالێت",
    "دورة المياه"
  ],
  "Corridor paint": [
    "بۆیاخی ڕاڕەو",
    "طلاء الممر"
  ],
  "Smoking area": [
    "شوێنی جگەرەکێشان",
    "منطقة التدخين"
  ],
  "Service entrance elevator": [
    "مەسعەدی دەروازەی خزمەتگوزاری",
    "مصعد مدخل الخدمة"
  ],
  "Service stairs": [
    "پلیکانەی خزمەتگوزاری",
    "درج الخدمة"
  ],
  "Lock water": [
    "قفڵی ئاو",
    "قفل الماء"
  ],
  "Garbage container": [
    "کۆنتەینەری خۆڵ",
    "حاوية النفايات"
  ],
  "Corridor garbage": [
    "خۆڵی ڕاڕەو",
    "نفايات الممر"
  ],
  "Balcony AC": [
    "سپلیتی باڵکۆن",
    "مكيف البلكونة"
  ],
  "AC timer": [
    "تایمەری سپلیت",
    "مؤقت المكيف"
  ],
  "Electric timer": [
    "تایمەری کارەبا",
    "مؤقت الكهرباء"
  ],
  "Service elevator": [
    "مەسعەدی خزمەتگوزاری",
    "مصعد الخدمة"
  ],
  "Balcony": [
    "باڵکۆن",
    "البلكونة"
  ],
  "Toilet": [
    "تەوالێت",
    "المرحاض"
  ],
  "Basement": [
    "ژێرزەمین",
    "السرداب"
  ],
  "Water room": [
    "ژووری ئاو",
    "غرفة المياه"
  ],
  "Garbage room": [
    "ژووری خۆڵ",
    "غرفة النفايات"
  ],
  "Electric room": [
    "ژووری کارەبا",
    "غرفة الكهرباء"
  ],
  "Stairs": [
    "پلیکانە",
    "الدرج"
  ],
  "Corridors": [
    "ڕاڕەوەکان",
    "الممرات"
  ],
  "WC men": [
    "تەوالێتی پیاوان",
    "دورة مياه الرجال"
  ],
  "WC women": [
    "تەوالێتی ئافرەتان",
    "دورة مياه النساء"
  ],
  "Outdoor": [
    "دەرەوە",
    "الخارج"
  ],
  "Lighting": [
    "ڕووناکی",
    "الإنارة"
  ],
  "Switch plug lighting": [
    "سویچ و پلاکی ڕووناکی",
    "مفاتيح ومقابس الإنارة"
  ],
  "Switch plug": [
    "سویچ و پلاک",
    "المفاتيح والمقابس"
  ],
  "Fan": [
    "پانکە",
    "المروحة"
  ],
  "Flush tank": [
    "سیفۆن",
    "خزان السيفون"
  ],
  "Toilet seat cover": [
    "سەرپۆشی کورسی تەوالێت",
    "غطاء مقعد المرحاض"
  ],
  "Hand bidet sprayer": [
    "شەتافە",
    "الشطاف"
  ],
  "Sink": [
    "مەغسەلە",
    "المغسلة"
  ],
  "Stone vanity top": [
    "بەردی سەر مەغسەلە",
    "سطح المغسلة الحجري"
  ],
  "Faucet": [
    "حەنەفیە",
    "الحنفية"
  ],
  "Soap holder": [
    "جێ سابوون",
    "حامل الصابون"
  ],
  "Toilet paper holder": [
    "جێ کاغەزی تەوالێت",
    "حامل ورق التواليت"
  ],
  "Toilet bowl (WC pan)": [
    "کورسی تەوالێت",
    "كرسي المرحاض"
  ],
  "Angle valve": [
    "سەمامی زاویە",
    "محبس الزاوية"
  ],
  "Submersible pump": [
    "پەمپی نوقمبوو",
    "مضخة غاطسة"
  ],
  "Electric submersible pump": [
    "پەمپی نوقمبووی کارەبایی",
    "مضخة غاطسة كهربائية"
  ]
};

export const E3M_WORDS: Record<AlertLang, Record<string, string>> = {
  en: {
    newTask: "New task", ground: "Ground", floor: "Floor", floors: "Floors", allFloors: "All floors",
    office: "Office", offices: "Offices", allOffices: "All offices",
    painter: "Painter", carpenter: "Carpenter", electrical: "Electrical", plumber: "Plumber", mechanical: "Mechanical room",
    urgent: "Urgent", high: "High", normal: "Normal", low: "Low", voice: "🎤 Voice note", sep: ", ",
  },
  ckb: {
    newTask: "ئەرکی نوێ", ground: "نهۆمی زەوی", floor: "نهۆمی", floors: "نهۆمەکانی", allFloors: "هەموو نهۆمەکان",
    office: "نووسینگەی", offices: "نووسینگەکانی", allOffices: "هەموو نووسینگەکان",
    painter: "بۆیاخچی", carpenter: "دارتاش", electrical: "کارەبا", plumber: "بۆریچی", mechanical: "ژووری میکانیکی",
    urgent: "بەپەلە", high: "بەرز", normal: "ئاسایی", low: "نزم", voice: "🎤 تێبینی دەنگی", sep: "، ",
  },
  ar: {
    newTask: "مهمة جديدة", ground: "الطابق الأرضي", floor: "الطابق", floors: "الطوابق", allFloors: "جميع الطوابق",
    office: "المكتب", offices: "المكاتب", allOffices: "جميع المكاتب",
    painter: "صباغ", carpenter: "نجار", electrical: "كهرباء", plumber: "سباك", mechanical: "الغرفة الميكانيكية",
    urgent: "عاجل", high: "عالي", normal: "عادي", low: "منخفض", voice: "🎤 ملاحظة صوتية", sep: "، ",
  },
};

/** "WC-1" → "تەوالێت-1". Text that is not a checklist item name stays as typed. */
export function e3mItemName(label: string, lang: AlertLang): string {
  if (lang === "en") return label;
  const m = /^(.*?)-(\d+)$/.exec(label);
  const base = m ? m[1] : label;
  const t = E3M_ITEM_NAMES[base];
  if (!t) return label;
  return t[lang === "ckb" ? 0 : 1] + (m ? "-" + m[2] : "");
}
