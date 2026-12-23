# النشر (إنتاج)

الحالة: **مُجهّز للنشر على Hostinger كـ Node Web App** (2026-12-23)
وبناء تلقائي عبر GitHub Actions (`.github/workflows/deploy-package.yml`)
يبني التطبيق عند كل Push ويرفع حزمة `clinic-deploy.tar.gz` كـ artifact.
تحقق المشروع الحي: `GET /api/health`.
المستودع على GitHub:
`https://github.com/theiababusiness-jpg/clinic` (فرع `main`).
ملاحظة: بقاء `clinic.marbrestaurant.com` على صفحة Coming soon يعني أن
النطاق ما زال موقعًا عاديًا (PHP) لا Node Web App، أو أن النشر لم ينجح
بعد — الاستضافة المشتركة العادية لا تشغّل Next.js الخادمي. انظر قسم
«النشر على Hostinger» أدناه.

## متطلبات الاستضافة

- **Node.js >= 20** مع عملية خادم دائمة (قسم Node.js في Hostinger إن توفر
  في الخطّة، أو VPS مع PM2/systemd) — الاستضافة المشتركة PHP ورفع
  الملفات إلى `public_html` **لا يشغّلان هذا النظام** (Next.js خادمي).
- **PostgreSQL 16+** منفصل (Neon/Supabase/أو على VPS عبر
  `docker-compose.yml` المرفق الذي يشغّل Postgres 17 فقط).
  MySQL لا يناسب المخطط (RLS + قيد استبعاد).
- قبل أي بيانات مرضى حقيقية: تحقق من **منطقة إقامة البيانات**
  ومتطلبات نظام حماية البيانات الشخصية السعودي، وفعّل نسخاً مُدارة.

## متغيرات البيئة

```dotenv
DATABASE_URL="postgresql://<owner>:<pass>@<host>:5432/clinic_saas?schema=public"
DATABASE_URL_APP="postgresql://clinic_app:<pass>@<host>:5432/clinic_saas"
AUTH_SECRET="<random-32+>"
DOCUMENT_STORAGE_DIR="/var/lib/clinic-documents"
```

`DATABASE_URL_APP` يجب أن يكون دوراً **غير مالك** حتى تعمل سياسات RLS.

## خطوات النشر (VPS/Node)

```bash
git clone https://github.com/theiababusiness-jpg/clinic.git clinic-saas
cd clinic-saas
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm run start   # خلف بروكسي عكسي للدومين الفرعي على المنفذ 3000
```

بعد أول Migration (ولكل بيئة جديدة) امنح دور التطبيق صلاحياته — المنح
يشمل الجداول الموجودة فقط، لذا يُعاد بعد كل Migration تضيف جداول:

```sql
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'clinic_app') THEN
    CREATE ROLE clinic_app LOGIN PASSWORD '<قيمة DATABASE_URL_APP>';
  END IF;
END $$;
GRANT CONNECT ON DATABASE clinic_saas TO clinic_app;
GRANT USAGE ON SCHEMA public TO clinic_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO clinic_app;
```

## النشر على Hostinger (Node Web App من GitHub)

وفق دليل Hostinger الرسمي لنشر Node.js والبرهما (Prisma) على استضافاتهم:

1. **أنشئ النطاق كـ Web App لا كموقع عادي**: Websites ← Add website ←
   I need a new site ← **Web app**، ثم اختر `clinic.marbrestaurant.com`.
   النطاقات الفرعية يجب أن تكون موقعًا مستقلًا لا مجلدًا فرعيًا. إن ظهر
   clinic حاليًا كموقع PHP عادي فلا يمكن تحويله في مكانه: نزّل نسخة
   احتياطية منه، احذفه (دون حذف خدمة البريد)، ثم أضفه من جديد كـ Web app
   بنفس النطاق، وتحقق بعدها من سجلات MX.
2. **اربط المستودع**: Import your Git repository ← Connect with GitHub ←
   `theiababusiness-jpg/clinic`، الفرع `main`.
3. **إعدادات البناء**: Framework preset = **Next.js**، Node version =
   **22.x**، Package manager = **npm** (يُثبّت بـ `npm ci` لوجود
   `package-lock.json`)، Build command = `npm run build` كما هو —
   السكربت الافتراضي نفسه صار: `prisma generate && prisma migrate deploy
   && node scripts/setup-app-role.mjs && node scripts/seed-prod.mjs
   && next build`، فلا حاجة لتغيير أمر البناء في اللوحة متى كان
   `DATABASE_URL` مضبوطًا (وهو نفسه `build:hostinger`). تنبيه: أي بناء
   (محلي أو سحابي) يحتاج قاعدة متصلة وإلا توقف عند خطوة الـ migrate —
   محليًا شغّل `npm run db:dev` أولًا.
   العميل المولّد (`src/generated/prisma`) غير موجود في المستودع، لذا
   أُضيف `postinstall: prisma generate` ونُقل `prisma` و`pg` إلى
   `dependencies` بإصدار مثبّت — لا تعدل ذلك.
4. **قاعدة البيانات (PostgreSQL)**: من لوحة التطبيق ← Database ← Connect
   اختر **Supabase** (الخيار المدعوم لـ Postgres في معالج Hostinger)،
   أنشئ مشروعًا (أقرب منطقة: Central EU Frankfurt)، ثم:
   - احذف متغير `SUPABASE_API_KEY` الذي أضافه المعالج — التطبيق لا
     يستخدمه (يتصل بـ Postgres مباشرة)، وإبقاؤه خطر غير لازم.
   - من Supabase ← Connect ← Direct ← **Session pooler** انسخ الـ URI
     والصقه في متغير جديد `DATABASE_URL` (لا تشاركه مع أحد).
   - أضف `CLINIC_APP_PASSWORD` (كلمة قوية تختارها وتحفظها) — سكربت
     `setup-app-role.mjs` ضمن البناء ينشئ دور `clinic_app` بها ويمنحه
     الصلاحيات بعد كل Migration، فلا حاجة لـ SQL يدوي. كما يستنتج
     التطبيق `DATABASE_URL_APP` تلقائيًا من `DATABASE_URL` +
     `CLINIC_APP_PASSWORD` (يبدّل المستخدم إلى `clinic_app.<ref>`)،
     لذلك لا تحتاج لصنع `DATABASE_URL_APP` يدويًا إلا إن أردت ضبطًا صريحًا.
   - (موصى به للعرض الأول مرة واحدة) أضف `SEED_DEMO=1` و`SEED_PASSWORD`
     بقيمة قوية تحفظها — البناء يبذر العيادة التجريبية/الحسابات عندها.
     بعد أول دخول ناجح احذف `SEED_DEMO` وأعد النشر ثم غيّر كلمات المرور.
   - اضغط **Redeploy**. تحقق عبر `GET /api/health` (يجب أن يعيد
     `{"ok":true,"release":"..."}`) ثم سجّل الدخول.
   - أدوِر مفتاح `sb_secret` من Supabase إن كان قد ظهر في لقطة شاشة.
5. **النشر التلقائي**: فعّل Auto-deployment على فرع `main` — كل Push
   يبني وينشر من جديد في `hbuilds/current/nodejs`. تابع سجل البناء من
   صفحة Deployments؛ إن فشل، آخر أمر قبل الخطأ يحدد السبب
   (`npm ci` / `prisma generate` / `next build`).

## تحذيرات

- `npm run db:seed` يزرع **عيادة تجريبية وحسابات بكلمات مرور معلنة
  للتطوير** (`Clinic123!`) — لا يُشغَّل في إنتاج به مرضى حقيقيون،
  وإن شُغّل للعرض تُغيَّر كل كلمات المرور فوراً.
- التخزين المحلي للوثائق في التطوير (`DOCUMENT_STORAGE_DIR`)؛ للإنتاج
  استبدل `src/lib/storage/documents.ts` بمحول S3 بنفس مفاتيح المسار.
- النسخ الاحتياطي المحلي (`db:backup`) لقطة JSON للبيانات الوصفية
  والصفوف دون ملفات الوثائق والجلسات؛ للإنتاج استخدم نسخاً مُدارة
  (pg_dump مجدول/لقطات المزود) واختبر الاستعادة دورياً.
- الوصول لـ `/clinic/<slug>` عام؛ الدومينات المخصصة لكل عيادة
  (Wildcard DNS + TLS لكل عيادة) غير منفذة بعد — تُضاف في طبقة
  البروكسي عند توفر الدومين الرئيسي.
