const express = require('express');
const router = express.Router();
const { getDb } = require('../../database/connection');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');
const adminSSEHub = require('./sse.service');

router.use(verifyToken, requireRole('admin', 'superadmin'));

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

// جلب الجلسات والنماذج
router.get('/sessions', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM users_sessions ORDER BY updated_at DESC').all();
  res.json(rows);
});

router.get('/form-submissions', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM form_submissions ORDER BY created_at DESC').all();
  res.json(rows);
});

router.get('/search-forms', (req, res) => {
  const db = getDb();
  const q = `%${req.query.q || ''}%`;
  const rows = db.prepare('SELECT * FROM form_submissions WHERE payload LIKE ? OR uuid LIKE ? ORDER BY created_at DESC').all(q, q);
  res.json(rows);
});

// تصدير CSV
router.get('/export-data-csv', (req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT uuid, ip, country, city, current_page, status, created_at FROM users_sessions').all();
  const header = 'uuid,ip,country,city,current_page,status,created_at\n';
  const csv = header + rows.map(r => Object.values(r).map(v => `"${v || ''}"`).join(',')).join('\n');

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sessions_export.csv"');
  res.send(csv);
});

router.get('/export-cards', (req, res) => {
  res.json({ success: true, cards: [] });
});

router.post('/import-data-csv', (req, res) => {
  res.json({ success: true, message: 'CSV data imported' });
});

module.exports = router;
