const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { getDb } = require('../../database/connection');
const authMiddleware = require('../../middlewares/auth.middleware');

const router = express.Router();

// POST /api/admin/login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'اسم المستخدم وكلمة المرور مطلوبان' });
  }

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

  res.json({ success: true,
    token,
    admin: {
      username: admin.username,
      role: admin.role,
    },
  });
});

// GET /api/admin/verify-session
router.get('/verify-session', authMiddleware, (req, res) => {
  res.json({ success: true,
    valid: true,
    username: req.user.username,
    role: req.user.role,
  });
});

// POST /api/admin/change-password
router.post('/change-password', authMiddleware, (req, res) => {
  const { oldPassword, newPassword } = req.body || {};
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'كلمة المرور القديمة والجديدة مطلوبتان' });
  }

  const db = getDb();
  const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(req.user.username);
  if (!admin || !bcrypt.compareSync(oldPassword, admin.password_hash)) {
    return res.status(401).json({ error: 'كلمة المرور الحالية غير صحيحة' });
  }

  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(newPassword, salt);
  db.prepare('UPDATE admins SET password_hash = ? WHERE username = ?').run(hash, req.user.username);

  res.json({ success: true, success: true, message: 'تم تغيير كلمة المرور بنجاح' });
});

// GET /api/admin/admins
router.get('/admins', authMiddleware, (req, res) => {
  const db = getDb();
  const admins = db.prepare('SELECT id, username, role, created_at FROM admins ORDER BY id ASC').all();
  res.json(admins);
});

// POST /api/admin/admins
router.post('/admins', authMiddleware, (req, res) => {
  const { username, password, role } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password required' });
  }
  const db = getDb();
  const salt = bcrypt.genSaltSync(10);
  const hash = bcrypt.hashSync(password, salt);
  const info = db.prepare('INSERT INTO admins (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)').run(
    username, hash, role || 'moderator', new Date().toISOString()
  );
  res.json({ success: true, success: true, admin: { id: info.lastInsertRowid, username, role: role || 'moderator' } });
});

// DELETE /api/admin/admins/:id
router.delete('/admins/:id', authMiddleware, (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM admins WHERE id = ?').run(req.params.id);
  res.json({ success: true, success: true });
});

module.exports = router;
