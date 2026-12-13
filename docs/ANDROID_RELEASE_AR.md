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

## الرفع إلى Google Play دون ملف مفتاح (الطريقة الموصى بها)

يدخل GitHub إلى Google بنفسه في كل تشغيل (Workload Identity Federation)، فلا يُحفظ مفتاح في أي مكان. وهي الطريقة الوحيدة حين تمنع مؤسسة Google Cloud إنشاء مفاتيح حسابات الخدمة (`iam.disableServiceAccountKeyCreation`).

1. في [console.cloud.google.com](https://console.cloud.google.com) اختر المشروع من أعلى الصفحة، ثم افتح **Cloud Shell** (أيقونة الطرفية أعلى اليمين)، والصق هذا كله (غيّر `athar-play` إن سمّيت حساب الخدمة باسم آخر):

```bash
SA_NAME=athar-play
PROJECT_ID=$(gcloud config get-value project)
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
SA="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"
gcloud services enable androidpublisher.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
gcloud iam service-accounts describe "$SA" >/dev/null 2>&1 || gcloud iam service-accounts create "$SA_NAME" --display-name="Athar Play upload"
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub"
gcloud iam workload-identity-pools providers create-oidc athar-repo --location=global --workload-identity-pool=github \
  --display-name="ATHAR repository" --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository_id=assertion.repository_id,attribute.ref=assertion.ref" \
  --attribute-condition="assertion.repository_id=='1131394531' && assertion.ref=='refs/heads/main'"
gcloud iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/attribute.repository_id/1131394531"
echo; echo "PLAY_WIF_PROVIDER = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/github/providers/athar-repo"; echo "PLAY_SERVICE_ACCOUNT = $SA"
```

   الشرط يقصر الدخول على هذا المستودع (رقمه `1131394531`) وفرعه الرئيسي `main` فقط.

2. في Play Console: **Users and permissions ← Invite new users**، أضف بريد حساب الخدمة (السطر الأخير `PLAY_SERVICE_ACCOUNT`)، وامنحه للتطبيق «Release apps to testing tracks» (ومعها production إن أردت).
3. في GitHub: **Settings ← Secrets and variables ← Actions ← تبويب Variables ← New repository variable**، أضف السطرين الأخيرين كما ظهرا:

| الاسم | القيمة |
|---|---|
| `PLAY_WIF_PROVIDER` | `projects/<رقم المشروع>/locations/global/workloadIdentityPools/github/providers/athar-repo` |
| `PLAY_SERVICE_ACCOUNT` | بريد حساب الخدمة |

**أو بملف مفتاح** (إن كانت مؤسستك تسمح به): أنشئ لحساب الخدمة مفتاح JSON، وضع نصه كاملًا في السرّ `PLAY_SERVICE_ACCOUNT_JSON`، ثم ادعُه في Play Console كما في الخطوة 2.

دون أيٍّ منهما يُبنى الملف الموقّع ويُرفق بالتشغيل فقط (اسمه `android-release-aab-signed`) لترفعه بيدك.

## كل إصدار

1. ادمج التغييرات في `main` (يرفع الإصدار ورقم البناء تلقائيًا ضمن كل طلب دمج).
2. **Actions ← Android release ← Run workflow** واختر المسار (internal) والحالة:
   - `completed`.
   - التطبيق الذي لم يُنشر بعد لا يقبل إلا `draft`، فيُعاد الرفع مسودةً تلقائيًا.
3. تظهر النسخة في Play Console ← Testing ← Internal testing.

مفتاح الرفع لا يُحفظ في المستودع، ويُحذف من جهاز البناء في نهاية كل تشغيل.

## تطبيق الساعة (Wear OS)

يُبنى «أثر» للساعة مع تطبيق الهاتف في كل إصدار، ويُوقَّع بالمفتاح نفسه، ويُرفع إلى مسار الساعة في التطبيق نفسه على Google Play:

| مسار الهاتف | مسار الساعة |
|---|---|
| internal | `wear:internal` (الاختبار الداخلي للساعة؛ إن لم يوجد يُنشأ `wear:qa` عبر الـ API) |
| beta | `wear:beta` |
| production | `wear:production` |

- رقم إصدار الساعة = 900000 + رقم إصدار الهاتف، فلا يتكرر أبدًا.
- **مرة واحدة قبل أول رفع:** Play Console ← Test and release ← Advanced settings ← Form factors ← Add form factor ← **Wear OS**، ووافق على شروط Wear OS. قبلها تفشل خطوة الساعة وحدها بتحذير، ويُنشر الهاتف كالعادة.
- **صور الساعة:** Actions ← **Wear OS screenshots** ← Run workflow مع `upload`. تؤخذ الصور من محاكي ساعة مربعة (٤٥٤×٤٥٤) وتستبدل صور Wear OS في صفحة المتجر.

## HUAWEI AppGallery

في كل إصدار `production` يُبنى ملف APK لـ AppGallery (`-Pstore=huawei`: التحديثات والتقييم تفتح AppGallery)، موقَّعًا بالمفتاح نفسه، ويُرسل إلى المراجعة عبر `tools/scripts/appgallery-upload.mjs`. الخيار `appgallery` في التشغيل: `auto` (الافتراضي: إرسال مع production فقط) أو `submit` أو `draft` أو `skip`.

### الإعداد مرة واحدة

1. AppGallery Connect ← **Users and permissions** ← API key ← **Connect API** ← تبويب **Service Account** ← Create:
   - Type: **Developer-level**.
   - Roles: **App administrator** (أو Administrator).
   - يُنزَّل ملف `…private.json` تلقائيًا.
2. GitHub ← Settings ← Secrets and variables ← Actions ← **Secrets** ← New repository secret:
   - الاسم `HUAWEI_SERVICE_ACCOUNT_JSON`، والقيمة: محتوى الملف كاملًا (افتحه في Notepad ثم Ctrl+A ثم Ctrl+C). احذف الملف بعدها أو احفظه في مكان آمن.
   - (بديل أقدم: API client، ويُحفظ في `HUAWEI_CLIENT_ID` و`HUAWEI_CLIENT_SECRET`.)
3. GitHub ← **Variables** ← New repository variable: `HUAWEI_APP_ID` = رقم التطبيق من AppGallery Connect ← My apps ← أثر ← App information ← **App ID**. به يفتح زر التحديث والمشاركة صفحة «أثر» على AppGallery.

دون هذه الأسرار يُبنى ملف APK الموقَّع ويُرفق بالتشغيل (`athar-appgallery-apk-signed`) لترفعه بيدك.

