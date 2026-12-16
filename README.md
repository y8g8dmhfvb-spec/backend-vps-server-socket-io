# خادم السوكيت المستقل للـ VPS (Backend VPS Server Socket.IO)

خادم خلفي مستقل مبني باستخدام **Express** و **Socket.IO** يعمل كبوابة اتصالات حية (Realtime Gateway) للربط المباشر بين:
1. **تطبيق العميل** (`Customer-tameni`)
2. **لوحة العمليات الحية للمشرفين** (`live-operations-dashboard`)

---

## الميزات الأساسية
- **مزامنة التتبع اللحظي (Telemetry)**: تتبع خطوات العميل وانتقاله بين الشاشات فوراً.
- **عزل الغرف الأمنية (Room Isolation)**: تخصيص غرفة خاصة لكل عميل `session_${sessionId}` وغرفة مؤمنة للمشرفين `admin_room`.
- **أوامر التوجيه الإداري المباشر (Remote Redirects)**: توجيه العميل لحظياً لأي خطوة من لوحة التحكم مع التحقق من الصلاحيات.
- **الدردشة الحية والتواجد**: دعم كامل لإرسال واستقبال الرسائل، مؤشر الكتابة (`typing indicator`) وسجل المحادثات.
- **جاهز للنشر على VPS**: يشمل إعدادات **PM2**، **Docker**، و **Nginx Reverse Proxy**.

---

## التشغيل السريع (Quickstart)

### 1. المتطلبات
- Node.js >= 18 أو Bun
- مدير حزم npm أو bun

### 2. التثبيت والتشغيل المحلي
```bash
git clone https://github.com/y8g8dmhfvb-spec/backend-vps-server-socket-io.git
cd backend-vps-server-socket-io
npm install
npm start
```

سيعمل الخادم تلقائياً على المنفذ `3001`:
- رابط فحص الحالة: `http://localhost:3001/health`
- مسار السوكيت: `ws://localhost:3001/socket.io/`

---

## النشر على خادم VPS (Ubuntu / Debian)

### الخيار أ: التشغيل كخدمة مستمرة باستخدام PM2
```bash
# 1. تثبيت PM2 عالمياً
npm install -g pm2

# 2. بدء الخادم عبر ملف الإعداد الجاهز
pm2 start ecosystem.config.cjs

# 3. حفظ الحالة ليعمل تلقائياً عند إعادة تشغيل السيرفر
pm2 save
pm2 startup
```

### الخيار ب: التشغيل عبر Docker Compose
```bash
docker-compose up -d --build
```

---

## إعداد Nginx كـ Reverse Proxy مع دعم WebSocket
انسخ محتوى `nginx/default.conf` إلى إعدادات موقعك في `/etc/nginx/sites-available/default`:
```nginx
server {
    listen 80;
    server_name api.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
```
ثم أعد تشغيل Nginx:
```bash
sudo nginx -t && sudo systemctl reload nginx
```

---

## ربط المستودعات بهذا الخادم

### في مستودع العميل (`Customer-tameni`)
في ملف `.env`:
```env
VITE_SOCKET_SERVER_URL=https://api.yourdomain.com
VITE_BACKEND_URL=https://api.yourdomain.com
VITE_API_BASE_URL=https://api.yourdomain.com
```

### في مستودع لوحة العمليات (`live-operations-dashboard`)
في ملف `.env`:
```env
VITE_SOCKET_SERVER_URL=https://api.yourdomain.com
VITE_BACKEND_URL=https://api.yourdomain.com
```

---

## رخصة المشروع
MIT License
