import Link from "next/link";
import { notFound } from "next/navigation";
import { queryGlobal } from "@/lib/db";

export const instant = false;

interface PublicService {
  id: string;
  nameAr: string;
  nameEn: string;
  price: string;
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
  branches: PublicBranch[];
  services: PublicService[];
}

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

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <div>
            <p className="text-lg font-bold text-teal-800">{clinic.nameAr}</p>
            <p dir="ltr" className="text-sm text-slate-500">{clinic.nameEn}</p>
          </div>
          <Link
            href="/login"
            className="rounded-lg bg-teal-700 px-4 py-2 font-medium text-white hover:bg-teal-800"
          >
            حجز موعد
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold leading-snug text-slate-900">
          أهلاً بكم في {clinic.nameAr}
        </h1>
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-slate-600">
          رعاية طبية منظمة بمواعيد واضحة ومتابعة مستمرة حتى اكتمال العلاج.
          اختر خدمتك أدناه، وسيؤكد الاستقبال موعدك ويرسل لك التذكير المناسب.
        </p>

        <section aria-label="خدماتنا" className="mt-10">
          <h2 className="text-2xl font-bold text-slate-900">خدماتنا</h2>
          {clinic.services.length === 0 ? (
            <p className="mt-4 text-slate-500">ستُضاف الخدمات قريباً.</p>
          ) : (
            <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {clinic.services.map((s) => (
                <li key={s.id} className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
                  <h3 className="font-bold text-slate-900">{s.nameAr}</h3>
                  <p dir="ltr" className="mt-1 text-left text-sm text-slate-500">
                    {s.nameEn}
                  </p>
                  <p className="mt-3 text-slate-700">
                    <span className="text-xl font-bold text-teal-800">{s.price}</span>{" "}
                    {s.currency} • {s.durationMinutes} دقيقة
                  </p>
                  {s.preparationRequired && (
                    <p className="mt-2 text-sm text-amber-700">
                      لهذه الخدمة متطلبات مسبقة — سيخبرك الاستقبال بها عند
                      تأكيد الموعد.
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="فروعنا" className="mt-10">
          <h2 className="text-2xl font-bold text-slate-900">فروعنا</h2>
          <ul className="mt-4 flex flex-wrap gap-3">
            {clinic.branches.map((b) => (
              <li
                key={b.id}
                className="rounded-full bg-white px-4 py-2 ring-1 ring-slate-200"
              >
                {b.nameAr}
                <span dir="ltr" className="ms-2 text-sm text-slate-500">{b.nameEn}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-slate-500 sm:px-6">
          <p>{clinic.nameAr} — جميع الحقوق محفوظة</p>
          <p>التوقيت: {clinic.timezone}</p>
        </div>
      </footer>
    </div>
  );
}
