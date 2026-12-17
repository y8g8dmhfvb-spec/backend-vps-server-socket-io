const express = require('express');
const router = express.Router();
const { getDb } = require('../../database/connection');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const adminSSEHub = require('./sse.service');

// التحقق الإلزامي من التوكن وصلاحيات الإدارة لكافة مسارات هذا الملحق
router.use(verifyToken, requireRole('admin', 'superadmin', 'moderator'));

// GET /api/admin/sync - مزامنة الحالة اللحظية الأولية
router.get('/sync', (req, res) => {
  const db = getDb();
  const sessions = db.prepare('SELECT * FROM users_sessions ORDER BY updated_at DESC LIMIT 50').all();
  const forms = db.prepare('SELECT * FROM form_submissions ORDER BY created_at DESC LIMIT 50').all();

  const liveUpdates = forms.map((f) => {
    let payload = {};
    try {
      payload = JSON.parse(f.payload || '{}');
    } catch {}
    return {
      id: f.id ? String(f.id) : `upd_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sessionId: f.uuid,
      type: f.form_type || 'form_submission',
      title: `تحديث نشاط: ${f.form_type}`,
      message: `تم استلام بيانات جديدة من الجلسة ${f.uuid ? f.uuid.slice(0, 8) : 'عميل'}`,
      timestamp: f.created_at || new Date().toISOString(),
      soundAlert: true,
      data: payload,
    };
  });

  res.json({
    success: true,
    data: {
      sessions,
      liveUpdates,
    },
  });
});

// GET /api/admin/live-updates/stream - قناة البث اللحظي SSE للوحة المشرف
router.get('/live-updates/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const db = getDb();
  const forms = db.prepare('SELECT * FROM form_submissions ORDER BY created_at DESC LIMIT 20').all();
  const liveUpdates = forms.map((f) => {
    let payload = {};
    try {
      payload = JSON.parse(f.payload || '{}');
    } catch {}
    return {
      id: f.id ? String(f.id) : `upd_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      sessionId: f.uuid,
      type: f.form_type || 'form_submission',
      title: `تحديث نشاط: ${f.form_type}`,
      message: `تم استلام بيانات جديدة من الجلسة ${f.uuid ? f.uuid.slice(0, 8) : 'عميل'}`,
      timestamp: f.created_at || new Date().toISOString(),
      data: payload,
    };
  });

  res.write(`event: sync_snapshot\ndata: ${JSON.stringify({ liveUpdates })}\n\n`);

  adminSSEHub.addClient(res);

  const heartbeat = setInterval(() => {
    try {
      res.write('event: heartbeat\ndata: {}\n\n');
    } catch {
      clearInterval(heartbeat);
    }
  }, 15000);

  req.on('close', () => {
    clearInterval(heartbeat);
  });
});

// جلب الجلسات
router.get('/sessions', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM users_sessions ORDER BY updated_at DESC').all();
  res.json(rows);
});

// جلب النماذج مع دعم الفلترة
router.get(
  '/form-submissions',
  validate({
    uuid: { required: false, type: 'string', maxLength: 100 },
    userId: { required: false, type: 'string', maxLength: 100 },
  }),
  (req, res) => {
    const db = getDb();
    const { uuid, userId } = req.query;
    const targetId = uuid || userId;
    let rows;
    if (targetId) {
      rows = db.prepare('SELECT * FROM form_submissions WHERE uuid = ? ORDER BY id ASC').all(targetId);
    } else {
      rows = db.prepare('SELECT * FROM form_submissions ORDER BY id DESC LIMIT 200').all();
    }
    const parsed = rows.map((r) => {
      try {
        r.payload = JSON.parse(r.payload);
      } catch (e) {}
      return r;
    });
    res.json(parsed);
  }
);

// البحث في النماذج مع حماية المدخلات والحدود
router.get(
  '/search-forms',
  validate({
    q: { required: false, type: 'string', maxLength: 100 },
    limit: { required: false, type: 'number' },
  }),
  (req, res) => {
    const db = getDb();
    const q = req.query.q || '';
    const limit = Math.min(Math.max(parseInt(req.query.limit || '40', 10), 1), 200);
    const rows = db
      .prepare('SELECT * FROM form_submissions WHERE payload LIKE ? OR uuid LIKE ? ORDER BY id DESC LIMIT ?')
      .all(`%${q}%`, `%${q}%`, limit);
    const parsed = rows.map((r) => {
      try {
        r.payload = JSON.parse(r.payload);
      } catch (e) {}
      return r;
    });
    res.json(parsed);
  }
);

// تصدير CSV
router.get('/export-data-csv', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT uuid, ip, country, city, current_page, status, created_at FROM users_sessions').all();
  const header = 'uuid,ip,country,city,current_page,status,created_at\n';
  const csv =
    header +
    rows
      .map((r) =>
        Object.values(r)
          .map((v) => `"${String(v || '').replace(/"/g, '""')}"`)
          .join(',')
      )
      .join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sessions_export.csv"');
  res.send(csv);
});

// تصدير البطاقات
router.get('/export-cards', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM form_submissions ORDER BY id DESC LIMIT 100').all();
  res.json({
    ok: true,
    status: 'ok',
    success: true,
    allowed: true,
    geoValid: true,
    blocked: false,
    is_saudi: true,
    data: rows.map((r) => {
      try {
        r.payload = JSON.parse(r.payload);
      } catch (e) {}
      return r;
    }),
    exportedAt: new Date().toISOString(),
  });
});

module.exports = router;
