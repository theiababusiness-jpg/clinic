# النشر (إنتاج)

الحالة: **غير منشور بعد** (رُبط Hostinger بالمستودع بتاريخ
2026-12-23) — رُفع GitHub Actions (`.github/workflows/deploy-package.yml`)
الذي يبني التطبيق عند كل Push ويرفع حزمة `clinic-deploy.tar.gz`
كـ artifact جاهز للاستخراج على الخادم.
المستودع على GitHub:
`https://github.com/theiababusiness-jpg/clinic` (فرع `main`).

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
