# Backend VPS Server (Socket.IO & Express)

خادم خلفي مستقل وعالي الأداء مبني باستخدام **Express** و **Socket.IO** مع طبقة حفظ بيانات مستمرة (SQLite) ونظام أمان متقدم، صُمم خصيصاً لربط تطبيق العميل (`Customer-tameni`) بلوحة العمليات والمراقبة الحية (`live-operations-dashboard`).

---

## 🌟 المميزات المعمارية

1. **دعم كامل ومطابق 100% لعقود الأحداث:**
   - استقبال أحداث العميل: `user:join`، `user:pageNavigation`، `user:statusUpdate`، وتحديثات النماذج الحية.
   - استقبال أوامر المشرف: `admin:redirectUser`، `admin:blockUser`، `admin:archiveUser`، `admin:clearAllData`، `admin:updateSiteSettings`.
   - محرك دردشة متزامن ثنائي الاتجاه يدعم `chat:message`، `user:typingStatus`، واسترجاع السجل التاريخي.
2. **واجهات REST API شاملة:**
   - توثيق وتسجيل دخول المشرفين مع حماية JWT وتشفير كلمات المرور عبر `bcryptjs`.
   - استعراض وتصدير بيانات الجلسات والبطاقات والنماذج عبر `/api/admin/form-submissions` و `/api/admin/export-cards`.
   - تهيئة العميل وفحص الموقع الجغرافي ورمز الأمان عبر `/api/user/init` و `/api/health`.
3. **قاعدة بيانات مدمجة وعالية الكفاءة:**
   - تخزين مستمر عبر محرك SQLite (وضع WAL عالي السرعة) لحفظ الجلسات، النماذج، والرسائل دون فقدانها عند إعادة تشغيل السيرفر.
4. **جاهز للنشر على خوادم VPS:**
   - ملفات تكوين جاهزة لـ PM2 Cluster Mode و Docker Compose و Nginx مع ترقية WebSocket وشهادات SSL.

---

## 🚀 التشغيل السريع

### المتطلبات
- **Node.js** >= 18 (يُفضل Node 22+) أو **Bun**

### التثبيت
```bash
npm install
```

### التكوين
انسخ ملف الإعدادات وقم بضبط المتغيرات:
```bash
cp .env.example .env
```

### بدء التشغيل
```bash
# وضع الإنتاج
npm start

# وضع التطوير
npm run dev

# تشغيل الاختبارات الآلية الشاملة
npm test
```

---

## 📋 اختبار التكامل والتحقق

يحتوي المشروع على اختبار آلي متكامل `tests/integration.test.js` يحاكي اتصال العميل المشرف، إرسال النماذج، التوجيه اللحظي، والدردشة:
```bash
npm test
```
