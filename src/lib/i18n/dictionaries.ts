export const LOCALES = ["ar", "en"] as const;
export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ar";

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "ar" || value === "en";
}

export function dirFor(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function intlLocale(locale: Locale): string {
  return locale === "ar" ? "ar-SA-u-nu-latn" : "en-US";
}

const ar = {
  "nav.today": "جدول اليوم",
  "nav.book": "حجز جديد",
  "nav.patients": "المرضى",
  "nav.walkIns": "الحضور المباشر",
  "nav.waitlist": "قائمة الانتظار",
  "nav.clinic": "إعدادات العيادة",
  "nav.lab": "المختبر",
  "nav.reports": "التقارير",
  "nav.inventory": "المخزون",
  "nav.tasks": "المهام",
  "nav.notifications": "الإشعارات",
  "nav.logout": "تسجيل الخروج",
  "nav.site": "موقع العيادة",
  "nav.themeDark": "داكن",
  "nav.themeLight": "فاتح",
  "common.loading": "جارٍ التحميل…",
  "common.save": "حفظ",
  "common.cancel": "إلغاء",
  "common.search": "بحث",
  "common.open": "فتح",
  "common.minutes": "دقيقة",
  "clinic.bookAppointment": "حجز موعد",
  "clinic.bookNow": "احجز موعدك الآن",
  "clinic.browseServices": "تصفح الخدمات",
  "clinic.services": "خدماتنا",
  "clinic.servicesHint": "أسعار واضحة ومدد محددة — دون مفاجآت.",
  "clinic.about": "من نحن",
  "clinic.branches": "فروعنا",
  "clinic.ready": "جاهز تبدأ؟",
  "clinic.prepRequired": "لهذه الخدمة متطلبات مسبقة — سيخبرك الاستقبال بها عند التأكيد.",
  "clinic.book": "احجز",
  "clinic.availableServices": "خدمة متاحة",
  "clinic.branchesCount": "فرع لخدمتك",
  "clinic.timezone": "توقيت العيادة",
  "clinic.rights": "جميع الحقوق محفوظة",
  "clinic.organized": "مواعيد منظمة • متابعة حتى اكتمال العلاج",
  "login.title": "تسجيل الدخول",
  "login.subtitle": "دخول طاقم العيادة والمهندس. تُحمى الجلسة في قاعدة البيانات وتُلغى فور تسجيل الخروج.",
  "login.email": "البريد الإلكتروني",
  "login.password": "كلمة المرور",
  "login.submit": "دخول",
  "login.loading": "جارٍ الدخول…",
  "portal.title": "بوابة المريض",
  "portal.upcoming": "مواعيدي القادمة",
  "portal.notifications": "إشعاراتي",
  "portal.documents": "مستنداتي",
  "portal.plans": "خطط علاجي ومدفوعاتي",
  "portal.consents": "موافقاتي",
  "portal.newBooking": "احجز موعداً جديداً",
  "portal.noUpcoming": "لا مواعيد قادمة حالياً. تواصل مع العيادة لحجز موعدك.",
} as const;

export type DictionaryKey = keyof typeof ar;

const en: Record<DictionaryKey, string> = {
  "nav.today": "Today's schedule",
  "nav.book": "New booking",
  "nav.patients": "Patients",
  "nav.walkIns": "Walk-ins",
  "nav.waitlist": "Waitlist",
  "nav.clinic": "Clinic settings",
  "nav.lab": "Lab",
  "nav.reports": "Reports",
  "nav.inventory": "Inventory",
  "nav.tasks": "Tasks",
  "nav.notifications": "Notifications",
  "nav.logout": "Log out",
  "nav.site": "Clinic website",
  "nav.themeDark": "Dark",
  "nav.themeLight": "Light",
  "common.loading": "Loading…",
  "common.save": "Save",
  "common.cancel": "Cancel",
  "common.search": "Search",
  "common.open": "Open",
  "common.minutes": "min",
  "clinic.bookAppointment": "Book an appointment",
  "clinic.bookNow": "Book your appointment",
  "clinic.browseServices": "Browse services",
  "clinic.services": "Our services",
  "clinic.servicesHint": "Clear prices and set durations — no surprises.",
  "clinic.about": "About us",
  "clinic.branches": "Our branches",
  "clinic.ready": "Ready to start?",
  "clinic.prepRequired": "This service needs preparation — reception will tell you when confirming.",
  "clinic.book": "Book",
  "clinic.availableServices": "available services",
  "clinic.branchesCount": "branches at your service",
  "clinic.timezone": "Clinic timezone",
  "clinic.rights": "All rights reserved",
  "clinic.organized": "Organized appointments • Follow-up until treatment is complete",
  "login.title": "Log in",
  "login.subtitle": "Clinic staff and engineer sign-in. Sessions are stored in the database and revoked on logout.",
  "login.email": "Email address",
  "login.password": "Password",
  "login.submit": "Log in",
  "login.loading": "Signing in…",
  "portal.title": "Patient portal",
  "portal.upcoming": "My upcoming appointments",
  "portal.notifications": "My notifications",
  "portal.documents": "My documents",
  "portal.plans": "My treatment plans & payments",
  "portal.consents": "My consents",
  "portal.newBooking": "Book a new appointment",
  "portal.noUpcoming": "No upcoming appointments. Contact the clinic to book yours.",
};

export const DICTIONARIES: Record<Locale, Record<DictionaryKey, string>> = { ar, en };

export function t(locale: Locale, key: DictionaryKey): string {
  return DICTIONARIES[locale][key] ?? DICTIONARIES.ar[key] ?? key;
}
