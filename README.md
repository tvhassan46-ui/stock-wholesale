# stock — الجملة أونلاين

منصة طلب بالجملة للحوانت والمقاهي. واجهة عربية (RTL) بالدارجة، فرنسية اختيارية، تطبيق PWA،
لوحة تحكم كاملة، وSupabase كخلفية (PostgreSQL + Auth + Realtime + Storage).

```
stock/
├── index.html          تطبيق الزبون
├── admin.html          لوحة التحكم
├── schema.sql          قاعدة البيانات كاملة (جداول، RLS، دوال، Seed)
├── manifest.json       PWA
├── service-worker.js   كاش + offline
├── offline.html
├── vercel.json
├── config.example.js
├── css/  base.css · app.css · admin.css
├── js/   config.js · data.js · app.js · admin.js · invoice.js · ui.js · icons.js · i18n.js · demo.js
└── assets/  logo · أيقونات · صور الأقسام · بانرات
```

---

## 1) تشغيل سريع بلا قاعدة البيانات (وضع تجريبي)

خدمة الملفات فقط:

```bash
cd stock
python -m http.server 5500
# أو
bunx serve . -l 5500
```

حل `http://127.0.0.1:5500/` للتطبيق، و`http://127.0.0.1:5500/admin.html` للوحة.

- دخول اللوحة التجريبي: `admin@stock.ma` / `admin123` (كاين فـ`js/config.js`).
- كل شي كيتسجل فـ`localStorage` ديال نفس الجهاز: منتجات، طلبيات، إعدادات.
- الوضع التجريبي كيتفعل أوتوماتيكيا إلى `SUPABASE_URL` و`SUPABASE_ANON_KEY` خاويين.

> ماتستعملش الوضع التجريبي فالإنتاج: كل زبون غادي يشوف بياناتو بوحدو.

## 2) إعداد Supabase

1. دخل لـ [supabase.com](https://supabase.com) وصاوب **New project** (اختار منطقة قريبة، مثلا `eu-west`).
2. عيّط على `SQL Editor` → `New query`.
3. نسخ **كل** ملف `schema.sql` ولصقو، من بعد `Run`. خاصو ينجح بلا أخطاء.
4. من `Project Settings → API` خد:
   - `Project URL` (بحال `https://xxxxx.supabase.co`)
   - `anon public key`
5. فتح `js/config.js` وحط القيمتين:

```js
window.STOCK_CONFIG = {
  SUPABASE_URL: 'https://xxxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...',
  ...
};
```

⛔ ماتحطش `service_role` key فالتطبيق. `anon` هي الوحيدة الآمنة.

## 3) إنشاء مدير (Admin)

1. فـ Supabase: `Authentication → Users → Add user` (Create new user)، حط الإيميل وكلمة المرور،
   وفعّل `Auto Confirm User`.
2. فـ `SQL Editor`:

```sql
update public.profiles
set role = 'admin', full_name = 'اسمك'
where id = (select id from auth.users where email = 'you@example.com');
```

3. دخل لـ `/admin.html` بنفس الإيميل وكلمة المرور.

الصلاحيات:

| الدور | كيفاش |
|---|---|
| `admin` | كل شي: مبيعات، حذف، إعدادات |
| `staff` | منتجات وطلبيات فقط، بلا أرقام مالية وبلا حذف منتجات |
| `customer` | طلباتو هو فقط + الكتالوغ العمومي |

الموظف: نفس الطريقة ولكن `role = 'staff'`.

## 4) Storage (صور المنتجات)

`schema.sql` كيصاوب bucket عمومي سميتو `products` مع سياسات:
- قراءة عمومية،
- رفع/تعديل للموظف والمدير،
- حذف للمدير فقط.

إلى ما تصاوبش أوتوماتيكيا، صاوبو بيدك: `Storage → New bucket → products → Public`.
من بعد فـ`Product → صورة → رفع` الصورة كتطلع لـStorage وكيتسجل الـURL.

## 5) مفاتيح API وملفات الإعداد

- `js/config.js` — الملف الحقيقي اللي كيقرا التطبيق (ماتحطوش فـGit إلى فيه أسرار، ولكن `anon` عمومية).
- `js/config.example.js` — نموذج للتوزيع.
- كاين نسخة `config.js` بلا مفاتيح، وهادشي كيخلي التطبيق يخدم تجريبيا.

## 6) تشغيل محلي مع Supabase

```bash
cd stock
python -m http.server 5500
```

حل `http://127.0.0.1:5500/`. Supabase كيقبل `localhost`. فـ`Authentication → URL Configuration`
زيد `http://127.0.0.1:5500` و`http://localhost:5500` فـRedirect URLs.

## 7) النشر على Vercel

**الطريقة 1 — CLI:**

```bash
cd stock
npx vercel        # أول مرة
npx vercel --prod
```

**الطريقة 2 — GitHub:**

1. دفع المجلد لـGitHub.
2. فـ Vercel: `Add New → Project` → اختار الريبو.
3. **Root Directory = `stock`** (مهم)، Framework = **Other**، Build Command خالي، Output = `.`.
4. Deploy.

من بعد النشر زيد الدومين فـSupabase: `Authentication → URL Configuration → Site URL` و`Redirect URLs`.

## 8) تثبيت التطبيق فالتيليفون

- **Android / Chrome:** حل الموقع → القائمة ⋮ → `Install app` (أو من صفحة «المحل» فالتطبيق).
- **iPhone / Safari:** زر المشاركة → `Add to Home Screen`.
- خاص HTTPS (Vercel كيوفرو أوتوماتيكيا) أو `localhost`.

---

## كيفاش كتخدم الطلبية

1. الزبون كيضيف منتجات للسلة (الثمن كيتحسب من الكتالوغ غير للعرض).
2. عند التأكيد، التطبيق كيبيع غير `product_id` و`qty` لـ RPC `place_order`.
3. السيرفر كيقفل صفوف المنتجات (`for update`)، كيتحقق من المخزون، كيحسب الأثمان، الروميز،
   التوصيل والحد الأدنى، من بعد كيكتب الطلبية + الأسطر + الفاتورة وكينقص المخزون — كلشي فمعاملة واحدة.
4. `client_token` كيمنع تكرار نفس الطلبية إلى ضغط الزبون جوج مرات.
5. إلغاء الطلبية (`set_order_status`) كيرجع المخزون أوتوماتيكيا.
6. الزبون كيتابع بـ`رقم الطلبية + الهاتف` (RPC `track_order`) بلا ما يفتح حساب.

## أدوات إضافية فاللوحة

- **CSV:** تصدير كل المنتجات، واستيراد ملف فيه الأعمدة:
  `sku,name_ar,name_fr,category,brand,barcode,pack_qty,pack_price,retail_unit_price,purchase_price,stock_qty,min_stock,discount,is_active,description_ar`
  (`category` = slug القسم، بحال `water`).
- **الفواتير:** A4 و 80mm من صفحة الطلبيات أو الفواتير.
- **Realtime:** الطلبيات الجديدة كتبان فاللوحة بلا تحديث الصفحة.
- **واتساب:** ملخص الطلبية من التطبيق ومن اللوحة.

## الأمان — نقاط مهمة

- كل الأسعار كتتحسب فالسيرفر. المتصفح كيبيع غير `product_id` + `qty`.
- RLS مفعّل على كل الجداول. الزبون ما كيقدرش يقرا طلبيات ناس آخرين.
- `orders` ما فيهاش سياسة insert: الطلبيات غير عبر `place_order`.
- الدور محمي بـtrigger: المستخدم ما كيبدلش الـrole ديالو.
- أي نص من المستخدم كيتهرب بـ`esc()` قبل ما يدخل HTML.

## الاختبار اليدوي (10 دقايق)

1. دخل لـ`/admin.html` بالإيميل ديال المدير.
2. `المنتجات → منتج جديد`، عمر الاسم والثمن والمخزون، حفظ.
3. حل `/` فتبويب آخر → المنتج كيبان فالكتالوغ.
4. قلب عليه، زيدو للسلة، كمل الطلبية بالاسم والهاتف والعنوان.
5. اللوحة كتعطي تنبيه «طلبية جديدة».
6. بدل الحالة لـ`قيد التحضير` من اللوحة.
7. فالزبون: `طلباتي → تتبع` كتبان المرحلة الجديدة.
8. `فاتورة → A4` ولا `80mm` وطبع.
9. رجع للمنتج: المخزون نقص بالكمية المطلوبة.
10. ألغي الطلبية → المخزون كيرجع.

## ملاحظات

- الأيقونات SVG داخلية (Lucide style) — بلا CDN. الخط Cairo من Google Fonts.
- Chart.js من CDN مثبّت (`4.4.4`).
- أيقونات التطبيق PNG جاهزة: `assets/icon-192.png` و`assets/icon-512.png`، مسجلين فـ`manifest.json`
  (وحدة `any` ووحدة `maskable`). الشعار فـالواجهة باقي SVG: `assets/logo.svg`.
- الملفات كلها بلا build. تعديل مباشر = تحديث مباشر.
