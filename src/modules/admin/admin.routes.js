const express = require('express');
const router = express.Router();
const { getDb } = require('../../database/connection');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');

router.use(verifyToken, requireRole('admin', 'superadmin'));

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
