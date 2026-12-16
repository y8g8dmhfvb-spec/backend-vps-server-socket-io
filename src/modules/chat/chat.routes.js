const express = require('express');
const { getDb } = require('../../database/connection');

const router = express.Router();

// GET /api/chat/enabled
router.get('/chat/enabled', (req, res) => {
  const db = getDb();
  const setting = db.prepare("SELECT value FROM site_settings WHERE key = 'chat_enabled'").get();
  const isEnabled = setting ? setting.value !== 'false' : true;
  res.json({
    enabled: isEnabled,
    chatEnabled: isEnabled,
  });
});

module.exports = router;
