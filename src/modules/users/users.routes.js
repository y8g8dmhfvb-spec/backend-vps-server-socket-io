const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../../database/connection');
const validate = require('../../middlewares/validate.middleware');

const router = express.Router();

// GET & POST /api/user/init مع التحقق من صحة المدخلات
const handleUserInit = (req, res) => {
  const db = getDb();
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';

  // Check if IP is blocked
  const isBlocked = db.prepare('SELECT ip FROM blocked_ips WHERE ip = ?').get(clientIp);
  if (isBlocked) {
    return res.status(403).json({ error: 'تم حظر الوصول وفقاً لسياسات الأمان' });
  }

  const existingUuid = req.body?.uuid || req.body?.userId || req.query?.uuid || req.query?.userId;
  const uuid = existingUuid || uuidv4();
  const now = new Date().toISOString();

  const existing = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
  if (existing) {
    db.prepare('UPDATE users_sessions SET ip = ?, status = ?, updated_at = ? WHERE uuid = ?').run(clientIp, 'online', now, uuid);
  } else {
    db.prepare(`
      INSERT INTO users_sessions 
      (uuid, user_id, socket_id, ip, country, country_code, city, region, current_page, status, user_agent, is_blocked, is_archived, is_viewed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
    `).run(uuid, uuid, null, clientIp, 'SA', 'SA', 'Riyadh', 'Riyadh', 'الصفحة الرئيسية', 'online', req.headers['user-agent'] || 'Unknown', now, now);
  }

  const csrfToken = `csrf_${uuid.slice(0, 8)}_${Date.now()}`;
  const token = `token_${uuid.slice(0, 8)}_${Date.now()}`;

  res.set('X-Api-Session-Token', uuid);
  res.set('X-Session-Token', token);
  res.set('X-CSRF-Token', csrfToken);

  res.json({
    ok: true,
    status: 'ok',
    success: true,
    allowed: true,
    geoValid: true,
    blocked: false,
    is_saudi: true,
    uuid,
    userId: uuid,
    id: uuid,
    visitor_token: token,
    token,
    csrfToken,
    csrf_token: csrfToken,
    userInfo: { uuid, userId: uuid },
    ip: clientIp,
    country: 'SA',
    countryCode: 'SA',
    city: 'Riyadh',
    region: 'Riyadh',
    firstVisit: !existingUuid,
  });
};

const userInitValidation = validate({
  uuid: { required: false, type: 'string', maxLength: 100 },
  userId: { required: false, type: 'string', maxLength: 100 },
});

router.get('/user/init', userInitValidation, handleUserInit);
router.post('/user/init', userInitValidation, handleUserInit);

// GET & POST /api/geo/check and /api/access-gate
const handleGeoCheck = (req, res) => {
  const clientIp = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.socket.remoteAddress || '127.0.0.1';
  res.json({
    ok: true,
    status: 'ok',
    success: true,
    allowed: true,
    geoValid: true,
    blocked: false,
    country: 'SA',
    countryCode: 'SA',
    city: 'Riyadh',
    region: 'Riyadh',
    ip: clientIp,
    is_saudi: true,
    allowed_countries: ['SA'],
    message: 'Access granted',
  });
};

router.get('/geo/check', handleGeoCheck);
router.post('/geo/check', handleGeoCheck);
router.get('/access-gate', handleGeoCheck);
router.post('/access-gate', handleGeoCheck);

module.exports = router;
