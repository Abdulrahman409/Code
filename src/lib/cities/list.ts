/**
 * Saudi cities and governorates (after-pilot item 13, decided 18 December
 * 2026): the thirteen regions and their governorates, with a few large
 * cities inside a governorate (Dhahran). Kept in code with Arabic and
 * English names; nothing is fetched from outside. The admin cannot edit the
 * list: a missing place is added here in a code update.
 *
 * Ids are stable lower-case names and are what the database stores, so an
 * id is never renamed once used. The display names may be corrected.
 */

export type Region = { id: string; ar: string; en: string };
export type City = { id: string; ar: string; en: string; region: string };

export const REGIONS: readonly Region[] = [
  { id: "riyadh", ar: "منطقة الرياض", en: "Riyadh Region" },
  { id: "makkah", ar: "منطقة مكة المكرمة", en: "Makkah Region" },
  { id: "madinah", ar: "منطقة المدينة المنورة", en: "Madinah Region" },
  { id: "qassim", ar: "منطقة القصيم", en: "Qassim Region" },
  { id: "eastern", ar: "المنطقة الشرقية", en: "Eastern Province" },
  { id: "asir", ar: "منطقة عسير", en: "Asir Region" },
  { id: "tabuk", ar: "منطقة تبوك", en: "Tabuk Region" },
  { id: "hail", ar: "منطقة حائل", en: "Hail Region" },
  { id: "northern-borders", ar: "منطقة الحدود الشمالية", en: "Northern Borders Region" },
  { id: "jazan", ar: "منطقة جازان", en: "Jazan Region" },
  { id: "najran", ar: "منطقة نجران", en: "Najran Region" },
  { id: "baha", ar: "منطقة الباحة", en: "Al Baha Region" },
  { id: "jouf", ar: "منطقة الجوف", en: "Al Jouf Region" },
];

type Row = [id: string, ar: string, en: string];

const BY_REGION: Record<string, Row[]> = {
  riyadh: [
    ["riyadh", "الرياض", "Riyadh"],
    ["diriyah", "الدرعية", "Diriyah"],
    ["kharj", "الخرج", "Al Kharj"],
    ["dawadmi", "الدوادمي", "Ad Dawadimi"],
    ["majmaah", "المجمعة", "Al Majma'ah"],
    ["quwaiyah", "القويعية", "Al Quwai'iyah"],
    ["wadi-dawasir", "وادي الدواسر", "Wadi Ad Dawasir"],
    ["aflaj", "الأفلاج", "Al Aflaj"],
    ["zulfi", "الزلفي", "Az Zulfi"],
    ["shaqra", "شقراء", "Shaqra"],
    ["hawtat-bani-tamim", "حوطة بني تميم", "Hawtat Bani Tamim"],
    ["afif", "عفيف", "Afif"],
    ["sulayyil", "السليل", "As Sulayyil"],
    ["dhurma", "ضرما", "Dhurma"],
    ["muzahmiyah", "المزاحمية", "Al Muzahimiyah"],
    ["rumah", "رماح", "Rumah"],
    ["thadiq", "ثادق", "Thadiq"],
    ["huraymila", "حريملاء", "Huraymila"],
    ["hariq", "الحريق", "Al Hariq"],
    ["ghat", "الغاط", "Al Ghat"],
    ["marat", "مرات", "Marat"],
    ["dilam", "الدلم", "Ad Dilam"],
    ["rayn", "الرين", "Ar Rayn"],
  ],
  makkah: [
    ["makkah", "مكة المكرمة", "Makkah"],
    ["jeddah", "جدة", "Jeddah"],
    ["taif", "الطائف", "Taif"],
    ["qunfudhah", "القنفذة", "Al Qunfudhah"],
    ["lith", "الليث", "Al Lith"],
    ["rabigh", "رابغ", "Rabigh"],
    ["khulais", "خليص", "Khulais"],
    ["jumum", "الجموم", "Al Jumum"],
    ["kamil", "الكامل", "Al Kamil"],
    ["khurmah", "الخرمة", "Al Khurmah"],
    ["ranyah", "رنية", "Ranyah"],
    ["turabah", "تربة", "Turabah"],
    ["muwayh", "المويه", "Al Muwayh"],
    ["maysan", "ميسان", "Maysan"],
    ["adham", "أضم", "Adham"],
    ["ardiyat", "العرضيات", "Al Ardiyat"],
    ["bahrah", "بحرة", "Bahrah"],
  ],
  madinah: [
    ["madinah", "المدينة المنورة", "Madinah"],
    ["yanbu", "ينبع", "Yanbu"],
    ["ula", "العلا", "AlUla"],
    ["mahd", "المهد", "Al Mahd"],
    ["hinakiyah", "الحناكية", "Al Hinakiyah"],
    ["badr", "بدر", "Badr"],
    ["khaybar", "خيبر", "Khaybar"],
    ["ais", "العيص", "Al Ais"],
    ["wadi-fara", "وادي الفرع", "Wadi Al Fara"],
  ],
  qassim: [
    ["buraydah", "بريدة", "Buraydah"],
    ["unaizah", "عنيزة", "Unaizah"],
    ["rass", "الرس", "Ar Rass"],
    ["mithnab", "المذنب", "Al Mithnab"],
    ["bukayriyah", "البكيرية", "Al Bukayriyah"],
    ["badai", "البدائع", "Al Badai"],
    ["asyah", "الأسياح", "Al Asyah"],
    ["nabhaniyah", "النبهانية", "An Nabhaniyah"],
    ["shimasiyah", "الشماسية", "Ash Shimasiyah"],
    ["uyun-jiwa", "عيون الجواء", "Uyun Al Jiwa"],
    ["riyadh-khabra", "رياض الخبراء", "Riyadh Al Khabra"],
    ["uqlat-suqur", "عقلة الصقور", "Uqlat As Suqur"],
    ["dariyah", "ضرية", "Dariyah"],
  ],
  eastern: [
    ["dammam", "الدمام", "Dammam"],
    ["khobar", "الخبر", "Khobar"],
    ["dhahran", "الظهران", "Dhahran"],
    ["ahsa", "الأحساء", "Al Ahsa"],
    ["hafar-batin", "حفر الباطن", "Hafar Al Batin"],
    ["jubail", "الجبيل", "Jubail"],
    ["qatif", "القطيف", "Qatif"],
    ["khafji", "الخفجي", "Khafji"],
    ["ras-tanura", "رأس تنورة", "Ras Tanura"],
    ["abqaiq", "بقيق", "Abqaiq"],
    ["nairyah", "النعيرية", "An Nairyah"],
    ["qaryat-ulya", "قرية العليا", "Qaryat Al Ulya"],
    ["udaid", "العديد", "Al Udaid"],
  ],
  asir: [
    ["abha", "أبها", "Abha"],
    ["khamis-mushait", "خميس مشيط", "Khamis Mushait"],
    ["bisha", "بيشة", "Bisha"],
    ["namas", "النماص", "An Namas"],
    ["muhayil", "محايل عسير", "Muhayil Asir"],
    ["sarat-abidah", "سراة عبيدة", "Sarat Abidah"],
    ["tathlith", "تثليث", "Tathlith"],
    ["rijal-alma", "رجال ألمع", "Rijal Alma"],
    ["ahad-rafidah", "أحد رفيدة", "Ahad Rafidah"],
    ["dhahran-janub", "ظهران الجنوب", "Dhahran Al Janub"],
    ["balqarn", "بلقرن", "Balqarn"],
    ["majardah", "المجاردة", "Al Majardah"],
    ["tanomah", "تنومة", "Tanomah"],
    ["birk", "البرك", "Al Birk"],
    ["bariq", "بارق", "Bariq"],
    ["tarib", "طريب", "Tarib"],
    ["harajah", "الحرجة", "Al Harajah"],
    ["amwah", "الأمواه", "Al Amwah"],
  ],
  tabuk: [
    ["tabuk", "تبوك", "Tabuk"],
    ["wajh", "الوجه", "Al Wajh"],
    ["duba", "ضباء", "Duba"],
    ["tayma", "تيماء", "Tayma"],
    ["umluj", "أملج", "Umluj"],
    ["haql", "حقل", "Haql"],
    ["bad", "البدع", "Al Bad"],
  ],
  hail: [
    ["hail", "حائل", "Hail"],
    ["baqa", "بقعاء", "Baqa"],
    ["ghazalah", "الغزالة", "Al Ghazalah"],
    ["shinan", "الشنان", "Ash Shinan"],
    ["hait", "الحائط", "Al Hait"],
    ["sulaymi", "السليمي", "As Sulaymi"],
    ["shamli", "الشملي", "Ash Shamli"],
    ["mawqaq", "موقق", "Mawqaq"],
    ["samira", "سميراء", "Samira"],
  ],
  "northern-borders": [
    ["arar", "عرعر", "Arar"],
    ["rafha", "رفحاء", "Rafha"],
    ["turaif", "طريف", "Turaif"],
    ["uwayqilah", "العويقيلة", "Al Uwayqilah"],
  ],
  jazan: [
    ["jazan", "جازان", "Jazan"],
    ["sabya", "صبيا", "Sabya"],
    ["abu-arish", "أبو عريش", "Abu Arish"],
    ["samtah", "صامطة", "Samtah"],
    ["harth", "الحرث", "Al Harth"],
    ["damad", "ضمد", "Damad"],
    ["rayth", "الريث", "Ar Rayth"],
    ["baish", "بيش", "Baish"],
    ["farasan", "فرسان", "Farasan"],
    ["dair", "الدائر", "Ad Dair"],
    ["ahad-masarihah", "أحد المسارحة", "Ahad Al Masarihah"],
    ["aidabi", "العيدابي", "Al Aidabi"],
    ["aridah", "العارضة", "Al Aridah"],
    ["darb", "الدرب", "Ad Darb"],
    ["tuwal", "الطوال", "At Tuwal"],
    ["harub", "هروب", "Harub"],
    ["fayfa", "فيفاء", "Fayfa"],
  ],
  najran: [
    ["najran", "نجران", "Najran"],
    ["sharurah", "شرورة", "Sharurah"],
    ["hubuna", "حبونا", "Hubuna"],
    ["badr-janub", "بدر الجنوب", "Badr Al Janub"],
    ["yadamah", "يدمة", "Yadamah"],
    ["thar", "ثار", "Thar"],
    ["khubash", "خباش", "Khubash"],
  ],
  baha: [
    ["baha", "الباحة", "Al Baha"],
    ["baljurashi", "بلجرشي", "Baljurashi"],
    ["mandaq", "المندق", "Al Mandaq"],
    ["makhwah", "المخواة", "Al Makhwah"],
    ["qilwah", "قلوة", "Qilwah"],
    ["aqiq", "العقيق", "Al Aqiq"],
    ["qura", "القرى", "Al Qura"],
    ["ghamid-zinad", "غامد الزناد", "Ghamid Az Zinad"],
    ["hajrah", "الحجرة", "Al Hajrah"],
    ["bani-hasan", "بني حسن", "Bani Hasan"],
  ],
  jouf: [
    ["sakaka", "سكاكا", "Sakaka"],
    ["qurayyat", "القريات", "Al Qurayyat"],
    ["dumat-jandal", "دومة الجندل", "Dumat Al Jandal"],
    ["tabarjal", "طبرجل", "Tabarjal"],
  ],
};

export const CITIES: readonly City[] = REGIONS.flatMap((r) =>
  BY_REGION[r.id].map(([id, ar, en]) => ({ id, ar, en, region: r.id })),
);

/** Ids in list order, for validation. */
export const CITY_IDS = CITIES.map((c) => c.id) as [string, ...string[]];

/** Every existing property became Riyadh when cities arrived (decided 18 December 2026). */
export const DEFAULT_CITY = "riyadh";

const byId = new Map(CITIES.map((c) => [c.id, c]));

export function isCity(id: string): boolean {
  return byId.has(id);
}

/** The city's name in the page's language; the id itself if it is not on the list. */
export function cityName(id: string, locale: string): string {
  const city = byId.get(id);
  return city ? (locale === "ar" ? city.ar : city.en) : id;
}

/** Cities grouped by region, for select lists. */
export function citiesByRegion(locale: string) {
  return REGIONS.map((r) => ({
    region: locale === "ar" ? r.ar : r.en,
    cities: CITIES.filter((c) => c.region === r.id).map((c) => ({
      value: c.id,
      label: locale === "ar" ? c.ar : c.en,
    })),
  }));
}
