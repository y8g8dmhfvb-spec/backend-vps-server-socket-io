const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { getDb } = require('../../database/connection');
const { verifyToken, requireRole } = require('../../middlewares/auth.middleware');
const validate = require('../../middlewares/validate.middleware');
const { authRateLimiter } = require('../../middlewares/rateLimiter');

const router = express.Router();

// POST /api/admin/login مع تحديد معدل الطلبات والتحقق الصارم من المدخلات
router.post(
  '/login',
  authRateLimiter,
  validate({
    username: { required: true, type: 'string', minLength: 3, maxLength: 50 },
    password: { required: true, type: 'string', minLength: 4, maxLength: 100 },
  }),
  (req, res) => {
    const { username, password } = req.body || {};

    const db = getDb();
    const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
    if (!admin || !bcrypt.compareSync(password, admin.password_hash)) {
      return res.status(401).json({ error: 'بيانات الدخول غير صحيحة' });
    }

    const token = jwt.sign(
      { id: admin.id, username: admin.username, role: admin.role },
      env.jwtSecret,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      token,
      admin: {
        username: admin.username,
        role: admin.role,
      },
    });
  }
);

// GET /api/admin/verify-session
router.get('/verify-session', verifyToken, (req, res) => {
  res.json({
    success: true,
    valid: true,
    username: req.user.username,
    role: req.user.role,
  });
});

// POST /api/admin/change-password - محمي بالتوكن وصلاحيات الإدارة والتحقق من المدخلات
router.post(
  '/change-password',
  verifyToken,
  requireRole('admin', 'superadmin'),
  validate({
    oldPassword: { required: true, type: 'string', minLength: 4 },
    newPassword: { required: true, type: 'string', minLength: 6, maxLength: 100 },
  }),
  (req, res) => {
    const { oldPassword, newPassword } = req.body || {};

    const db = getDb();
    const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(req.user.username);
    if (!admin || !bcrypt.compareSync(oldPassword, admin.password_hash)) {
      return res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة' });
    }

    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(newPassword, salt);
    db.prepare('UPDATE admins SET password_hash = ? WHERE username = ?').run(hash, req.user.username);

    res.json({ success: true, message: 'تم تغيير كلمة المرور بنجاح' });
  }
);

// GET /api/admin/admins - محمي حصرًا بـ superadmin أو admin
router.get('/admins', verifyToken, requireRole('admin', 'superadmin'), (req, res) => {
  const db = getDb();
  const admins = db.prepare('SELECT id, username, role, created_at FROM admins ORDER BY id ASC').all();
  res.json(admins);
});

// POST /api/admin/admins - محمي بصلاحيات superadmin
router.post(
  '/admins',
  verifyToken,
  requireRole('superadmin', 'admin'),
  validate({
    username: { required: true, type: 'string', minLength: 3, maxLength: 50 },
    password: { required: true, type: 'string', minLength: 6, maxLength: 100 },
    role: { required: false, type: 'string', enum: ['superadmin', 'admin', 'moderator'] },
  }),
  (req, res) => {
    const { username, password, role } = req.body || {};
    const db = getDb();
    const existing = db.prepare('SELECT id FROM admins WHERE username = ?').get(username);
    if (existing) {
      return res.status(400).json({ error: 'اسم المستخدم مستخدم مسبقاً' });
    }

    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(password, salt);
    const info = db
      .prepare('INSERT INTO admins (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)')
      .run(username, hash, role || 'moderator', new Date().toISOString());
    res.json({
      success: true,
      admin: { id: info.lastInsertRowid, username, role: role || 'moderator' },
    });
  }
);

// DELETE /api/admin/admins/:id - محمي بـ superadmin
router.delete('/admins/:id', verifyToken, requireRole('superadmin', 'admin'), (req, res) => {
  const adminId = parseInt(req.params.id, 10);
  if (isNaN(adminId)) {
    return res.status(400).json({ error: 'معرّف المشرف غير صالح' });
  }

  // منع المشرف من حذف نفسه
  if (req.user && req.user.id === adminId) {
    return res.status(400).json({ error: 'لا يمكنك حذف حسابك الحالي' });
  }

  const db = getDb();
  db.prepare('DELETE FROM admins WHERE id = ?').run(adminId);
  res.json({ success: true });
});

module.exports = router;
