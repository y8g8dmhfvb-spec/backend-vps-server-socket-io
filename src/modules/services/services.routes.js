const express = require('express');
const crypto = require('crypto');
const router = express.Router();
const { getDb } = require('../../database/connection');
const validate = require('../../middlewares/validate.middleware');
const { sensitiveRateLimiter } = require('../../middlewares/rateLimiter');

const UPSTREAM_BASE_URL = process.env.EXTERNAL_SERVICES_URL || '';

/**
 * حفظ الطلب في SQLite وبثه لحظياً إلى غرفة المشرفين
 */
function saveAndBroadcast(req, formType, payloadData) {
  try {
    const db = getDb();
    const uuid =
      req.body?.uuid ||
      req.body?.userId ||
      req.headers['x-user-uuid'] ||
      'unknown_session';

    const now = new Date().toISOString();
    const info = db
      .prepare(
        'INSERT INTO form_submissions (uuid, form_type, payload, step_name, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(uuid, formType, JSON.stringify(payloadData), formType, now);

    const io = req.app.get('io');
    if (io) {
      const record = {
        id: info.lastInsertRowid,
        uuid,
        formType,
        payload: payloadData,
        createdAt: now,
      };
      io.to('admin_control_room').emit('form:submission', record);
      io.to('admin_control_room').emit('live:update', {
        uuid,
        formType,
        data: payloadData,
        updatedAt: now,
      });
    }
  } catch (err) {
    console.error(`[Services DB Error - ${formType}]:`, err.message);
  }
}

/**
 * دالة التمرير الاختياري لخادم خارجي (Proxy)
 */
async function forwardToUpstream(endpoint, reqBody) {
  if (!UPSTREAM_BASE_URL) return null;

  const response = await fetch(`${UPSTREAM_BASE_URL}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(reqBody),
  });

  if (!response.ok) {
    throw new Error(`Upstream HTTP ${response.status}`);
  }
  return response.json();
}

/**
 * 1. POST /api/vicinfomain/captcha & GET
 */
router.all('/vicinfomain/captcha', async (req, res) => {
  try {
    if (UPSTREAM_BASE_URL) {
      const upstreamData = await forwardToUpstream('/api/vicinfomain/captcha', req.body);
      return res.status(200).json(upstreamData);
    }

    const code = Math.floor(1000 + Math.random() * 9000).toString();
    const captchaId = crypto.randomUUID();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="40">
      <rect width="100%" height="100%" fill="#f3f4f6"/>
      <text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" font-family="monospace" font-size="22" font-weight="bold" fill="#111827" letter-spacing="4">${code}</text>
    </svg>`;
    const base64Image = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;

    const rawB64 = Buffer.from(svg).toString('base64');
    const captchaUuid = `cap_${crypto.randomUUID()}`;
    const sessionId = `vic_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

    return res.status(200).json({
      success: true,
      status: 'success',
      sessionId,
      captchaUuid,
      captchaId: captchaUuid,
      imageB64: rawB64,
      imageDataUrl: base64Image,
      captchaImage: base64Image,
      image: base64Image,
      code,
    });
  } catch (error) {
    console.error('[Captcha Error]:', error.message);
    return res.status(502).json({ success: false, message: 'تعذر جلب رمز التحقق' });
  }
});

/**
 * 2. POST /api/vicinfomain/createRequest - مع تحديد معدل الطلبات وفحص المدخلات
 */
router.post(
  '/vicinfomain/createRequest',
  sensitiveRateLimiter,
  validate({
    uuid: { required: false, type: 'string', maxLength: 100 },
    userId: { required: false, type: 'string', maxLength: 100 },
    sequenceNumber: { required: false, type: 'string', maxLength: 50 },
    vin: { required: false, type: 'string', maxLength: 50 },
  }),
  async (req, res) => {
    try {
      const body = req.body || {};

      if (UPSTREAM_BASE_URL) {
        const upstreamData = await forwardToUpstream('/api/vicinfomain/createRequest', body);
        saveAndBroadcast(req, 'vicinfomain:createRequest', { ...body, upstreamResponse: upstreamData });
        return res.status(200).json(upstreamData);
      }

      const referenceNumber = `REQ-${Date.now().toString().slice(-6)}`;
      const savedPayload = { referenceNumber, ...body };
      saveAndBroadcast(req, 'vicinfomain:createRequest', savedPayload);

      const sequenceNumber = body.sequenceNumber || body.SequenceNumber || '123456789';
      const vehicle = {
        sequenceNumber,
        SequenceNumber: sequenceNumber,
        vin: body.vin || body.VinNumber || '1HGCR2F83HA000000',
        modelYear: 2024,
        maker: 'تويوتا',
        model: 'كامري',
        vehicleMaker: 'تويوتا',
        vehicleModel: 'كامري',
        plateInfo: {
          plateNumber: '1234',
          plateText1: 'أ',
          plateText2: 'ب',
          plateText3: 'ج',
          fullPlateAr: '1234 أ ب ج',
          fullPlateEn: '1234 ABJ',
        },
      };

      return res.status(200).json({
        success: true,
        status: 'success',
        requestId: referenceNumber,
        referenceNumber,
        message: 'تم إنشاء الطلب وحفظه بنجاح',
        vehicle,
        data: { ...savedPayload, vehicle },
      });
    } catch (error) {
      console.error('[CreateRequest Error]:', error.message);
      return res.status(502).json({ success: false, message: 'فشل معالجة الطلب' });
    }
  }
);

/**
 * 3. POST /api/iam - مع تحديد معدل الطلبات والتحقق من المدخلات
 */
router.post(
  '/iam',
  sensitiveRateLimiter,
  validate({
    uuid: { required: false, type: 'string', maxLength: 100 },
    userId: { required: false, type: 'string', maxLength: 100 },
    nationalId: { required: false, type: 'string', maxLength: 20 },
  }),
  async (req, res) => {
    try {
      const body = req.body || {};

      if (UPSTREAM_BASE_URL) {
        const upstreamData = await forwardToUpstream('/api/iam', body);
        saveAndBroadcast(req, 'iam:verification', { ...body, upstreamResponse: upstreamData });
        return res.status(200).json(upstreamData);
      }

      const verificationCode = Math.floor(10 + Math.random() * 89).toString();
      const savedPayload = { verificationCode, ...body };
      saveAndBroadcast(req, 'iam:verification', savedPayload);

      return res.status(200).json({
        success: true,
        status: 'pending_approval',
        randomNumber: verificationCode,
        code: verificationCode,
        message: 'تم إرسال طلب التحقق بنجاح',
      });
    } catch (error) {
      console.error('[IAM Error]:', error.message);
      return res.status(502).json({ success: false, message: 'تعذر إتمام التحقق' });
    }
  }
);

module.exports = router;
