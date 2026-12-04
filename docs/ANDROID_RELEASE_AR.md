# إصدار أندرويد من GitHub

مسار العمل **Android release** يبني نسخة Play **الموقّعة** من الفرع الرئيسي، ويرفعها إلى Google Play (الاختبار الداخلي افتراضيًا) مع ملاحظات «ما الجديد» من `docs/PLAY_WHATS_NEW_<الإصدار>.txt`.

## الإعداد مرة واحدة

في GitHub: **Settings ← Secrets and variables ← Actions ← New repository secret**:

| الاسم | القيمة |
|---|---|
| `ATHAR_UPLOAD_KEYSTORE_BASE64` | ملف مفتاح الرفع (.jks) بصيغة base64: في الطرفية `base64 -w0 upload.jks` (ماك: `base64 -i upload.jks`) |
| `ATHAR_KEYSTORE_PASSWORD` | كلمة سر الملف |
| `ATHAR_KEY_ALIAS` | اسم المفتاح (alias) |
| `ATHAR_KEY_PASSWORD` | كلمة سر المفتاح (إن اختلفت عن كلمة سر الملف) |
| `PLAY_SERVICE_ACCOUNT_JSON` | (اختياري) مفتاح حساب خدمة من Play Console، كامل نص ملف JSON |

**حساب الخدمة:**
1. في Google Cloud Console أنشئ حساب خدمة (Service account) وأنشئ له مفتاح JSON.
2. فعّل **Google Play Android Developer API** للمشروع نفسه.
3. في Play Console: **Users and permissions ← Invite new users**، أضف بريد حساب الخدمة. امنحه صلاحية التطبيق «Release to testing tracks» (ومعها production إن أردت).

دون `PLAY_SERVICE_ACCOUNT_JSON` يُبنى الملف الموقّع ويُرفق بالتشغيل فقط (اسمه `android-release-aab-signed`) لترفعه بيدك.

## كل إصدار

1. ادمج التغييرات في `main` (يرفع الإصدار ورقم البناء تلقائيًا ضمن كل طلب دمج).
2. **Actions ← Android release ← Run workflow** واختر المسار (internal) والحالة:
   - `completed`.
   - التطبيق الذي لم يُنشر بعد لا يقبل إلا `draft`، فيُعاد الرفع مسودةً تلقائيًا.
3. تظهر النسخة في Play Console ← Testing ← Internal testing.

مفتاح الرفع لا يُحفظ في المستودع، ويُحذف من جهاز البناء في نهاية كل تشغيل.
