import type { CSSProperties } from "react";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import LocaleToggle from "@/components/locale-toggle";
import ThemeToggle from "@/components/theme-toggle";
import { queryGlobal } from "@/lib/db";
import {
  DEFAULT_LOCALE,
  isLocale,
  t,
  type Locale,
} from "@/lib/i18n/dictionaries";

export const instant = false;

interface PublicService {
  id: string;
  nameAr: string;
  nameEn: string;
  price: number | string;
  currency: string;
  durationMinutes: number;
  preparationRequired: boolean;
}

interface PublicBranch {
  id: string;
  nameAr: string;
  nameEn: string;
}

interface PublicClinic {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  currency: string;
  timezone: string;
  brandColor: string;
  taglineAr: string | null;
  taglineEn: string | null;
  aboutAr: string | null;
  aboutEn: string | null;
  branches: PublicBranch[];
  services: PublicService[];
}

function formatPrice(price: number | string): string {
  const n = typeof price === "string" ? Number(price) : price;
  return Number.isInteger(n) ? String(n) : n.toFixed(2);
}

function CalendarIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
      <path d="M12 21s-6.5-5.5-6.5-10.5a6.5 6.5 0 1 1 13 0C18.5 15.5 12 21 12 21Z" strokeLinejoin="round" />
      <circle cx="12" cy="10.5" r="2.3" />
    </svg>
  );
}

const FEATURES: Record<Locale, { title: string; body: string }[]> = {
  ar: [
    {
      title: "مواعيد بلا انتظار مبهم",
      body: "حجز مؤكد بوقت محدد، وتنبيه قبل الموعد، وقائمة انتظار تملأ الفراغات عند الإلغاء.",
    },
    {
      title: "خطة تعرفها قبل أن تبدأ",
      body: "عرض سعر واضح وموافقة موثقة قبل أي علاج، ومدفوع ومتبقٍّ يظهران لك دائماً.",
    },
    {
      title: "خصوصية محفوظة",
      body: "لا تفاصيل طبية في رسائل التذكير أبداً، وبياناتك معزولة ومعك حق سحب أي موافقة متى شئت.",
    },
  ],
  en: [
    {
      title: "No vague waiting",
      body: "A confirmed time, a reminder before your visit, and a waitlist that fills cancellations.",
    },
    {
      title: "A plan you know upfront",
      body: "A clear quote and documented consent before any treatment, with paid and remaining always visible.",
    },
    {
      title: "Privacy respected",
      body: "Reminders never contain clinical details, your data stays isolated, and any consent can be withdrawn.",
    },
  ],
};

export default async function ClinicPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const rows = await queryGlobal<{ clinic: PublicClinic | null }>(
    `SELECT public_clinic_by_slug($1) AS clinic`,
    [slug],
  );
  const clinic = rows[0]?.clinic;
  if (!clinic) notFound();

  const jar = await cookies();
  const cookieLocale = jar.get("clinic-locale")?.value;
  const locale: Locale = isLocale(cookieLocale) ? cookieLocale : DEFAULT_LOCALE;
  const isEn = locale === "en";
  const clinicName = isEn ? clinic.nameEn : clinic.nameAr;
  const otherName = isEn ? clinic.nameAr : clinic.nameEn;
  const tagline = isEn
    ? (clinic.taglineEn ?? clinic.taglineAr)
    : (clinic.taglineAr ?? clinic.taglineEn);
  const brand = clinic.brandColor || "#0f766e";
  const rootStyle = { "--brand": brand } as CSSProperties;

  return (
    <div
      style={rootStyle}
      className="relative min-h-screen overflow-hidden bg-gradient-to-b from-teal-50 via-white to-slate-50 text-slate-900 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 dark:text-slate-100"
    >
      {/* Ambient gradient orbs (decorative) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute -top-32 start-[-6rem] h-96 w-96 rounded-full opacity-25 blur-3xl"
          style={{ background: "var(--brand)" }}
        />
        <div
          className="absolute top-[34rem] end-[-8rem] h-[28rem] w-[28rem] rounded-full opacity-15 blur-3xl"
          style={{ background: "var(--brand)" }}
        />
      </div>

      <header className="glass sticky top-3 z-20 mx-3 mt-3 rounded-2xl sm:mx-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold text-white shadow-lg"
              style={{ background: "var(--brand)" }}
            >
              {clinic.nameAr.replace(/^عيادة\s*/, "").charAt(0) || "ع"}
            </span>
            <div>
              <p className="font-bold leading-tight">{clinicName}</p>
              <p dir={isEn ? "rtl" : "ltr"} className="text-xs text-slate-500 dark:text-slate-400">
                {otherName}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LocaleToggle />
            <Link
              href="/login"
              className="rounded-full px-4 py-2 font-bold text-white shadow transition hover:opacity-90"
              style={{ background: "var(--brand)" }}
            >
              {t(locale, "clinic.bookAppointment")}
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero */}
        <section className="reveal pb-10 pt-14 text-center sm:pt-20">
          <p
            className="mx-auto inline-flex rounded-full px-4 py-1 text-sm font-medium ring-1"
            style={{ background: "color-mix(in srgb, var(--brand) 10%, white)", color: "var(--brand)" }}
          >
            {t(locale, "clinic.organized")}
          </p>
          <h1 className="mx-auto mt-5 max-w-3xl text-4xl font-bold leading-tight sm:text-5xl">
            {isEn ? `Welcome to ${clinicName}` : `أهلاً بكم في ${clinicName}`}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
            {tagline ??
              (isEn
                ? "Organized care with clear appointments and follow-up until treatment is complete."
                : "رعاية طبية منظمة بمواعيد واضحة ومتابعة مستمرة حتى اكتمال العلاج.")}
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Link
              href="/login"
              className="rounded-full px-7 py-3.5 text-lg font-bold text-white shadow-xl transition hover:-translate-y-0.5 hover:opacity-95"
              style={{ background: "var(--brand)" }}
            >
              {t(locale, "clinic.bookNow")}
            </Link>
            <a
              href="#services"
              className="glass rounded-full px-7 py-3.5 text-lg font-bold text-slate-800 dark:text-slate-100"
            >
              {t(locale, "clinic.browseServices")}
            </a>
          </div>

          <dl className="mx-auto mt-12 grid max-w-3xl grid-cols-3 gap-3 sm:gap-4">
            {[
              { value: clinic.services.length, label: t(locale, "clinic.availableServices") },
              { value: clinic.branches.length, label: t(locale, "clinic.branchesCount") },
              { value: clinic.timezone, label: t(locale, "clinic.timezone") },
            ].map((s) => (
              <div key={s.label} className="glass lift-card rounded-2xl px-3 py-5">
                <dd className="truncate text-xl font-bold sm:text-2xl" style={{ color: "var(--brand)" }}>
                  {s.value}
                </dd>
                <dt className="mt-1 text-sm text-slate-500 dark:text-slate-400">{s.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* About */}
        <section aria-label={t(locale, "clinic.about")} className="reveal py-8" style={{ animationDelay: "0.1s" }}>
          <div className="glass rounded-[2rem] p-7 sm:p-10">
            <h2 className="text-2xl font-bold">{t(locale, "clinic.about")}</h2>
            <p className="mt-3 max-w-3xl leading-loose text-slate-600 dark:text-slate-300">
              {(isEn ? clinic.aboutEn : clinic.aboutAr) ??
                (isEn
                  ? clinic.aboutAr ??
                    "We believe great care starts with great organization: clear appointments, a record that follows you, and privacy-respecting reminders."
                  : "نؤمن أن العلاج الجيد يبدأ بتنظيم جيد: مواعيد واضحة، وملف طبي يرافقك، وتذكيرات تحترم خصوصيتك.")}
            </p>
            <div className="mt-7 grid gap-4 sm:grid-cols-3">
              {FEATURES[locale].map((f, i) => (
                <article
                  key={f.title}
                  className="lift-card reveal rounded-2xl bg-white/70 p-5 ring-1 ring-slate-200/70 dark:bg-slate-800/60 dark:ring-slate-700/60"
                  style={{ animationDelay: `${0.15 + i * 0.1}s` }}
                >
                  <h3 className="font-bold" style={{ color: "var(--brand)" }}>{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{f.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Services */}
        <section id="services" aria-label={t(locale, "clinic.services")} className="reveal scroll-mt-28 py-8" style={{ animationDelay: "0.15s" }}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">{t(locale, "clinic.services")}</h2>
              <p className="mt-1 text-slate-500 dark:text-slate-400">
                {t(locale, "clinic.servicesHint")}
              </p>
            </div>
          </div>
          {clinic.services.length === 0 ? (
            <p className="glass mt-6 rounded-2xl px-5 py-8 text-slate-500">ستُضاف الخدمات قريباً.</p>
          ) : (
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {clinic.services.map((s, i) => (
                <li
                  key={s.id}
                  className="glass lift-card reveal rounded-[1.5rem] p-6"
                  style={{ animationDelay: `${0.1 + i * 0.08}s` }}
                >
                  <span
                    aria-hidden="true"
                    className="flex h-12 w-12 items-center justify-center rounded-2xl text-xl font-bold"
                    style={{
                      background: "color-mix(in srgb, var(--brand) 14%, white)",
                      color: "var(--brand)",
                    }}
                  >
                    {(isEn ? s.nameEn : s.nameAr).charAt(0)}
                  </span>
                  <h3 className="mt-4 text-lg font-bold">{isEn ? s.nameEn : s.nameAr}</h3>
                  <p dir={isEn ? "rtl" : "ltr"} className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
                    {isEn ? s.nameAr : s.nameEn}
                  </p>
                  <p className="mt-4 flex items-center gap-2 text-slate-700 dark:text-slate-200">
                    <span className="text-2xl font-bold" style={{ color: "var(--brand)" }}>
                      {formatPrice(s.price)}
                    </span>
                    <span className="text-sm text-slate-500 dark:text-slate-400">{s.currency}</span>
                  </p>
                  <p className="mt-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                    <ClockIcon /> {s.durationMinutes} {t(locale, "common.minutes")}
                  </p>
                  {s.preparationRequired && (
                    <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-100 dark:bg-amber-950/50 dark:text-amber-200 dark:ring-amber-900">
                      {t(locale, "clinic.prepRequired")}
                    </p>
                  )}
                  <Link
                    href="/login"
                    className="mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2 font-bold text-white transition hover:opacity-90"
                    style={{ background: "var(--brand)" }}
                  >
                    <CalendarIcon /> {t(locale, "clinic.book")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Branches */}
        <section aria-label={t(locale, "clinic.branches")} className="reveal py-8" style={{ animationDelay: "0.2s" }}>
          <h2 className="text-2xl font-bold">{t(locale, "clinic.branches")}</h2>
          <ul className="mt-5 flex flex-wrap gap-3">
            {clinic.branches.map((b) => (
              <li key={b.id} className="glass lift-card flex items-center gap-2 rounded-full px-5 py-3">
                <span style={{ color: "var(--brand)" }}><PinIcon /></span>
                <span className="font-medium">{isEn ? b.nameEn : b.nameAr}</span>
                <span dir={isEn ? "rtl" : "ltr"} className="text-sm text-slate-500 dark:text-slate-400">{isEn ? b.nameAr : b.nameEn}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* CTA */}
        <section className="reveal py-10" style={{ animationDelay: "0.25s" }}>
          <div
            className="overflow-hidden rounded-[2rem] p-8 text-center text-white shadow-2xl sm:p-12"
            style={{
              background:
                "linear-gradient(135deg, var(--brand), color-mix(in srgb, var(--brand) 55%, black))",
            }}
          >
            <h2 className="text-2xl font-bold sm:text-3xl">{t(locale, "clinic.ready")}</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/85">
              {isEn
                ? "Book in a minute — we'll send a confirmation and reminder that respects your privacy, with no clinical details."
                : "احجز في دقيقة، وسنرسل لك تأكيداً وتذكيراً يحترم خصوصيتك — بلا أي تفاصيل طبية في الرسالة."}
            </p>
            <Link
              href="/login"
              className="mt-6 inline-block rounded-full bg-white px-8 py-3.5 font-bold text-slate-900 shadow-lg transition hover:-translate-y-0.5"
            >
              {t(locale, "clinic.bookNow")}
            </Link>
          </div>
        </section>
      </main>

      <footer className="relative border-t border-slate-200/70 bg-white/60 backdrop-blur dark:border-slate-800 dark:bg-slate-900/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-slate-500 dark:text-slate-400 sm:px-6">
          <p>{clinicName} — {t(locale, "clinic.rights")}</p>
          <p>
            {isEn ? "Local time" : "التوقيت المحلي"}: <span dir="ltr">{clinic.timezone}</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
