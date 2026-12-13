# movieverse — تحديثات Windows

<img src="app/web/public/assets/movieverse.png" width="104" alt="movieverse">

[تحميل النسخة الكاملة لويندوز 64 بت](https://github.com/awoadak-glitch/palma-windos/releases/latest/download/movieverse-Windows-x64.zip) · [التحديث اليدوي](https://github.com/awoadak-glitch/palma-windos/releases/latest/download/movieverse-Windows-Update.zip) · [نسخة التلفاز](https://github.com/awoadak-glitch/palma-tv/releases/latest/download/movieverse.apk)

فك ضغط النسخة الكاملة في مجلد مستقل وشغّل `movieverse.exe`. إذا كان التطبيق مثبتًا لديك، يمكنك استخدام زر التحديث داخله. يحمل ملف التشغيل في الحزمة الكاملة الاسم والأيقونة الجديدين. يبقى اسم الملف القديم على القرص عند التحديث من داخل التطبيق.

## تفعيل التحديث في نسختك

افتح **الإعدادات ← تحديث movieverse** ثم اضغط **التحقق من التحديث**. مصدر التحديث مدمج في البرنامج ولا يحتاج إدخال رابط أو حفظ إعدادات.

عند توفر إصدار جديد، اضغط **تنزيل التحديث** ثم **إعادة التشغيل وتثبيت التحديث**. إذا كنت تستخدم 2.4.2، نزّل التحديث من الزر الحالي، تختفي خانة الرابط بعد إعادة التشغيل.

يُحتفظ بسجل المشاهدة والمفضلة والإعدادات. إذا لم يبدأ الإصدار الجديد بنجاح، يعود التطبيق إلى آخر إصدار مؤكد.

- [أحدث إصدار وحزمة التثبيت](https://github.com/awoadak-glitch/palma-windos/releases/latest)
- [حالة البناء واختبار Windows](https://github.com/awoadak-glitch/palma-windos/actions/workflows/palma-release.yml)

## نشر إصلاح جديد

1. عدّل كود التطبيق داخل مجلد `app`، واكتب وصف التغيير في `release.json`.
2. احفظ التعديل على فرع `main`.
3. يشغّل GitHub اختبارات الكود وتجربة تشغيل التحديث والرجوع عنه على Windows.
4. بعد نجاح الفحوص، ينشر إصدارًا جديدًا برقم `2.4.<رقم تشغيل workflow>`، يمكن تنزيله من داخل movieverse.

التحديثات المنشورة اختيارية. تغيير أوسكار يحتاج تعديل توافق movieverse أولًا ثم نشر الإصلاح هنا.
حزمة التحديث الصغيرة تجدّد كود التطبيق وواجهته، تغيير Electron أو FFmpeg أو bootstrap يحتاج حزمة تثبيت مناسبة.

## محتويات المشروع

- `app`: كود movieverse والواجهة وآلية التحديث.
- `tests`: اختبارات الجلسات والبروتوكول والتحديث.
- `scripts`: أدوات التغليف والتحقق وملف تثبيت الإضافة.
- `.github/workflows/palma-release.yml`: اختبار Windows وبناء ونشر الإصدارات.

التفاصيل الفنية في [README-AR.md](README-AR.md).
