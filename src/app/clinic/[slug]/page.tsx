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
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" strokeLinecap="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4 text-zinc-400 dark:text-zinc-500" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-4 w-4" aria-hidden="true">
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
  const about =
    (isEn ? clinic.aboutEn : clinic.aboutAr) ??
    (isEn
      ? clinic.aboutAr ??
        "We believe great care starts with great organization: clear appointments, a record that follows you, and privacy-respecting reminders."
      : "نؤمن أن العلاج الجيد يبدأ بتنظيم جيد: مواعيد واضحة، وملف طبي يرافقك، وتذكيرات تحترم خصوصيتك.");

  const brand = clinic.brandColor || "#0f766e";
  const rootStyle = { "--brand": brand } as CSSProperties;

  const stats = [
    { value: clinic.services.length, label: t(locale, "clinic.availableServices") },
    { value: clinic.branches.length, label: t(locale, "clinic.branchesCount") },
    { value: clinic.timezone, label: t(locale, "clinic.timezone") },
  ];

  return (
    <div
      style={rootStyle}
      className="min-h-screen bg-[var(--surface-soft)] text-[var(--ink)]"
    >
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-base font-bold text-white"
              style={{ background: "var(--brand)" }}
            >
              {clinicName.charAt(0) || "ع"}
            </span>
            <div className="min-w-0">
              <p className="truncate font-semibold leading-tight">{clinicName}</p>
              <p dir={isEn ? "rtl" : "ltr"} className="truncate text-xs text-[var(--muted)]">
                {otherName}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
            <LocaleToggle />
            <Link
              href="/login"
              className="rounded-md px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90"
              style={{ background: "var(--brand)" }}
            >
              {t(locale, "clinic.bookAppointment")}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Hero — content first, one primary action */}
        <section className="py-10 sm:py-14">
          <p className="text-sm font-medium" style={{ color: "var(--brand)" }}>
            {t(locale, "clinic.organized")}
          </p>
          <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight sm:text-4xl">
            {isEn ? `Welcome to ${clinicName}` : `أهلاً بكم في ${clinicName}`}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--muted)]">
            {tagline ??
              (isEn
                ? "Organized care with clear appointments and follow-up until treatment is complete."
                : "رعاية طبية منظمة بمواعيد واضحة ومتابعة مستمرة حتى اكتمال العلاج.")}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-md px-5 py-2.5 font-semibold text-white transition hover:opacity-90"
              style={{ background: "var(--brand)" }}
            >
              <CalendarIcon /> {t(locale, "clinic.bookNow")}
            </Link>
            <a
              href="#services"
              className="rounded-md border border-[var(--line)] bg-[var(--surface)] px-5 py-2.5 font-semibold transition hover:bg-[var(--surface-soft)]"
            >
              {t(locale, "clinic.browseServices")}
            </a>
          </div>

          <dl className="mt-10 grid max-w-2xl grid-cols-3 gap-4">
            {stats.map((s) => (
              <div key={s.label} className="border-t-2 pt-3" style={{ borderColor: "var(--brand)" }}>
                <dd dir="ltr" className="truncate text-start text-xl font-semibold tabular-nums sm:text-2xl">{s.value}</dd>
                <dt className="mt-1 text-sm text-[var(--muted)]">{s.label}</dt>
              </div>
            ))}
          </dl>
        </section>

        {/* About */}
        <section aria-label={t(locale, "clinic.about")} className="border-t border-[var(--line)] py-8">
          <h2 className="text-base font-semibold">{t(locale, "clinic.about")}</h2>
          <p className="mt-3 max-w-3xl text-sm leading-loose text-[var(--muted)]">{about}</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-3">
            {FEATURES[locale].map((f) => (
              <article
                key={f.title}
                className="lift-card rounded-lg border border-[var(--line)] bg-[var(--surface)] p-4"
              >
                <h3 className="text-base font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Services */}
        <section id="services" aria-label={t(locale, "clinic.services")} className="scroll-mt-24 border-t border-[var(--line)] py-8">
          <h2 className="text-base font-semibold">{t(locale, "clinic.services")}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{t(locale, "clinic.servicesHint")}</p>
          {clinic.services.length === 0 ? (
            <div className="mt-6 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface)] px-5 py-10 text-center">
              <p className="font-medium">{isEn ? "No services yet" : "لا خدمات بعد"}</p>
              <p className="mt-1 text-sm text-[var(--muted)]">
                {isEn ? "Services will be added soon." : "ستُضاف الخدمات قريباً."}
              </p>
            </div>
          ) : (
            <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {clinic.services.map((s) => (
                <li
                  key={s.id}
                  className="lift-card flex flex-col rounded-lg border border-[var(--line)] bg-[var(--surface)] p-5"
                >
                  <h3 className="font-semibold">{isEn ? s.nameEn : s.nameAr}</h3>
                  <p dir={isEn ? "rtl" : "ltr"} className="mt-0.5 text-sm text-[var(--muted)]">
                    {isEn ? s.nameAr : s.nameEn}
                  </p>
                  <p className="mt-4 flex items-baseline gap-2">
                    <span className="text-xl font-semibold tabular-nums" style={{ color: "var(--brand)" }}>
                      {formatPrice(s.price)}
                    </span>
                    <span className="text-sm text-[var(--muted)]">{s.currency}</span>
                  </p>
                  <p className="mt-2 flex items-center gap-2 text-sm text-[var(--muted)]">
                    <ClockIcon /> <span className="tabular-nums">{s.durationMinutes}</span>{" "}
                    {t(locale, "common.minutes")}
                  </p>
                  {s.preparationRequired && (
                    <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900">
                      {t(locale, "clinic.prepRequired")}
                    </p>
                  )}
                  <Link
                    href="/login"
                    className="mt-auto inline-flex w-fit items-center gap-2 pt-5 font-medium transition hover:opacity-90"
                    style={{ color: "var(--brand)" }}
                  >
                    <CalendarIcon /> {t(locale, "clinic.book")}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Branches */}
        <section aria-label={t(locale, "clinic.branches")} className="border-t border-[var(--line)] py-8">
          <h2 className="text-base font-semibold">{t(locale, "clinic.branches")}</h2>
          <ul className="mt-4 flex flex-wrap gap-3">
            {clinic.branches.map((b) => (
              <li
                key={b.id}
                className="flex items-center gap-2 rounded-md border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5"
              >
                <span style={{ color: "var(--brand)" }}>
                  <PinIcon />
                </span>
                <span className="font-medium">{isEn ? b.nameEn : b.nameAr}</span>
                <span dir={isEn ? "rtl" : "ltr"} className="text-sm text-[var(--muted)]">
                  {isEn ? b.nameAr : b.nameEn}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* CTA — flat brand band, one action */}
        <section className="border-t border-[var(--line)] py-10">
          <div
            className="rounded-lg px-6 py-8 text-center text-white sm:px-10"
            style={{ background: "var(--brand)" }}
          >
            <h2 className="text-xl font-semibold sm:text-2xl">{t(locale, "clinic.ready")}</h2>
            <p className="mx-auto mt-2 max-w-xl text-sm text-white/85">
              {isEn
                ? "Book in a minute — we'll send a confirmation and reminder that respects your privacy, with no clinical details."
                : "احجز في دقيقة، وسنرسل لك تأكيداً وتذكيراً يحترم خصوصيتك — بلا أي تفاصيل طبية في الرسالة."}
            </p>
            <Link
              href="/login"
              className="mt-5 inline-block rounded-md bg-white px-6 py-2.5 font-semibold text-zinc-900 transition hover:bg-zinc-100"
            >
              {t(locale, "clinic.bookNow")}
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--line)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm text-[var(--muted)] sm:px-6">
          <p>
            {clinicName} — {t(locale, "clinic.rights")}
          </p>
          <p>
            {isEn ? "Local time" : "التوقيت المحلي"}: <span dir="ltr">{clinic.timezone}</span>
          </p>
        </div>
      </footer>
    </div>
  );
}
