# نظام إدارة العيادات (SaaS)

نظام عام لإدارة العيادات بجميع تخصصاتها بنموذج الاشتراك، مع عزل كامل بين
العيادات، وصلاحيات دقيقة، وسجل طبي لا يُمحى بعد الاعتماد.

## الحالة الآن

- **منشور على** https://clinic.marbrestaurant.com — صحة النشر:
  `GET /api/health`. المستودع: `theiababusiness-jpg/clinic` (فرع `main`)،
  وكل Push يُعيد بناءه على Hostinger تلقائياً (`build:hostinger`).
- **منجز ومُختبَر محلياً ومنشوراً:** العزل والصلاحيات والجلسات، المواعيد
  بلا تعارض، الحجز الذاتي والعام، الزيارات والسجلات الموقعة، خطط العلاج
  والموافقات والمدفوعات، المختبر الكامل، قائمة الانتظار مع الترقية
  التلقائية ومتابعة الغياب، الحضور المباشر Walk-in، التقارير، المخزون،
  الوثائق الخاصة، وبوابة المريض — عبر Next.js 16 + React 19 + TypeScript
  + Tailwind 4 + Prisma 7.10.1 + Postgres (12 Migration).
- **اختبارات دائمة في المستودع:** `npm test` (Vitest) + `npm run db:verify`
  (فحوص قاعدة حية) + `npm run e2e` (تسعة سيناريوهات HTTP في `tests/e2e`).
- **محاكاة متبقية:** توصيل واتساب/SMS الخارجي عبر Adapter لاحق (الصفوف
  تُنشأ وتُفحص موافقاتها والعامل الدوري يعالجها)، والوثائق محلياً خلف
  واجهة جاهزة لـ S3، وZATCA/الدفع/التأمين عند توفر حساباتها.

## تشغيل محلي

```bash
npm run db:dev      # Postgres دائم على 55433 (بيانات في %TEMP%)
npm run db:seed     # عيادة النور التجريبية + حسابات Clinic123! للتطوير فقط
npm run dev         # http://localhost:3000  (/login للدخول)
npm run worker:notifications   # عامل الإشعارات وانتهاء العروض (اختياري)
npm run e2e         # سيناريوهات HTTP الكاملة ضد الخادم الجاري
```

حسابات التطوير (كلمة المرور `Clinic123!` في شاشة الدخول أيضاً):
`owner@noor.test`، `reception@noor.test`، `doctor@noor.test`،
`patient@noor.test`، `lab@noor.test`، و`platform@clinic-saas.local` للمهندس.

## وثائق

- `docs/DECISIONS.md` — مراجعة الرؤية والقرارات الكبيرة.
- `docs/PHASE1-SLICE.md` — نطاق الشريحة الأولى وبوابات القبول.
- `docs/DEPLOYMENT.md` — النشر على Hostinger/Node + Supabase ومتغيرات البيئة.

## قرارات مقفلة

السعودية (SAR، Asia/Riyadh، PDPL) • قاعدة Postgres واحدة + `tenant_id` +
RLS • تخصص كبيانات (أسنان/علاج طبيعي/جلدية/طب عام) فوق أساس واحد •
صلاحية = دور × فرع × عيادة • سجلات موقعة لا تُمحى (Trigger + Append-only).
