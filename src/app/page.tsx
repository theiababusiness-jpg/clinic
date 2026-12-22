import Link from "next/link";

// Platform foundation page (Phase 1A). This is NOT a clinic public site yet;
// the per-clinic site template comes after tenant/branch seeding works.
export default function HomePage() {
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <p className="text-lg font-bold text-teal-800">نظام إدارة العيادات</p>
          <span className="flex items-center gap-3">
            <span className="rounded-full bg-teal-50 px-3 py-1 text-sm font-medium text-teal-800 ring-1 ring-teal-100">
              المرحلة 1A — الأساس
            </span>
            <Link href="/clinic/noor-dental" className="font-medium text-teal-800 hover:underline">
              موقع عيادة تجريبية
            </Link>
            <Link href="/login" className="font-medium text-teal-800 hover:underline">
              تسجيل الدخول
            </Link>
          </span>
        </div>
      </header>

      <main id="foundation" className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <h1 className="text-3xl font-bold leading-snug text-slate-900 sm:text-4xl">
          من الحجز الأول إلى اكتمال العلاج،
          <span className="text-teal-700"> في نظام واحد لكل التخصصات</span>
        </h1>
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-slate-600">
          أساس جامعي للعيادات بجميع تخصصاتها: عزل كامل بين العيادات،
          صلاحيات دقيقة حسب الدور والفرع، مواعيد تمنع التعارض، وسجل طبي
          زمني لا يُمحى بعد الاعتماد. التخصص يضيف قوالب وحقوله الخاصة
          دون تغيير الأساس.
        </p>

        <section
          aria-label="مبادئ الأساس"
          className="mt-10 grid gap-4 sm:grid-cols-3"
        >
          <article className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            <h2 className="font-bold text-slate-900">عزل كامل</h2>
            <p className="mt-2 leading-relaxed text-slate-600">
              كل سجل وملف وإشعار وتقرير مرتبط بعيادة واحدة ومحمي على مستوى
              قاعدة البيانات، لا في الواجهة فقط.
            </p>
          </article>
          <article className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            <h2 className="font-bold text-slate-900">مواعيد بلا تعارض</h2>
            <p className="mt-2 leading-relaxed text-slate-600">
              حالات موعد موثقة في الخادم بسجل انتقالات كامل، مع سبب إلزامي
              للإلغاء وعدم الحضور، ولقطة سعر ومدة عند الحجز.
            </p>
          </article>
          <article className="rounded-2xl bg-white p-6 ring-1 ring-slate-200">
            <h2 className="font-bold text-slate-900">سجل لا يُمحى</h2>
            <p className="mt-2 leading-relaxed text-slate-600">
              التعديل على سجل معتمد ينشئ إصداراً جديداً بصاحبه ووقته،
              والأصل محفوظ دائماً.
            </p>
          </article>
        </section>

        <section
          aria-label="حالة التأسيس"
          className="mt-8 rounded-2xl bg-teal-800 p-6 text-white"
        >
          <h2 className="text-xl font-bold">حالة التأسيس الحالية</h2>
          <ul className="mt-3 list-disc space-y-1 ps-5 leading-relaxed text-teal-50">
            <li>آلة حالات المواعيد ومصفوفة الصلاحيات والحقول المخصصة مُختبَرة آلياً.</li>
            <li>قوالب طب الأسنان والعلاج الطبيعي مهيأة كبيانات فوق الأساس نفسه.</li>
            <li>التالي: قاعدة البيانات والعزل الفعلي، ثم تسجيل الدخول والعيادة التجريبية.</li>
          </ul>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-slate-500 sm:px-6">
          نظام إدارة العيادات (SaaS) — صفحة الأساس، وليست موقع عيادة بعد.
        </div>
      </footer>
    </div>
  );
}
