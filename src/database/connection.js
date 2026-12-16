const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

let db = null;

function getDb() {
  if (db) return db;

  const dbDir = path.dirname(env.dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  const { DatabaseSync } = require('node:sqlite');
  db = new DatabaseSync(env.dbPath);

  try {
    db.exec('PRAGMA journal_mode = WAL;');
  } catch (e) {}

  // Run schema initialization
  db.exec(`
    CREATE TABLE IF NOT EXISTS users_sessions (
      uuid TEXT PRIMARY KEY,
      user_id TEXT,
      socket_id TEXT,
      ip TEXT,
      country TEXT,
      country_code TEXT,
      city TEXT,
      region TEXT,
      current_page TEXT DEFAULT 'الصفحة الرئيسية',
      status TEXT DEFAULT 'online',
      user_agent TEXT,
      is_blocked INTEGER DEFAULT 0,
      is_archived INTEGER DEFAULT 0,
      is_viewed INTEGER DEFAULT 0,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS form_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT,
      form_type TEXT,
      payload TEXT,
      step_name TEXT,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT,
      session_id TEXT,
      sender TEXT,
      text TEXT,
      is_read INTEGER DEFAULT 0,
      created_at TEXT
    );

    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admin_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT,
      preference_key TEXT,
      preference_value TEXT,
      UNIQUE(admin_username, preference_key)
    );

    CREATE TABLE IF NOT EXISTS blocked_ips (
      ip TEXT PRIMARY KEY,
      reason TEXT,
      blocked_at TEXT
    );

    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password_hash TEXT,
      role TEXT DEFAULT 'superadmin',
      created_at TEXT
    );
  `);

  // Seed Admin
  const admin = db.prepare('SELECT id FROM admins WHERE username = ?').get(env.defaultAdmin.username);
  if (!admin) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(env.defaultAdmin.password, salt);
    db.prepare('INSERT INTO admins (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)').run(
      env.defaultAdmin.username, hash, 'superadmin', new Date().toISOString()
    );
  }

  // Seed default site settings
  const defaults = [
    ['website_url', 'https://tameni.com'],
    ['allowed_country_codes', JSON.stringify(['SA', 'AE', 'KW', 'BH', 'OM', 'QA'])],
    ['chat_premade_messages', JSON.stringify(['مرحباً بك، كيف يمكنني مساعدتك؟', 'يرجى تزويدنا برقم الهوية', 'تم التحقق بنجاح'])]
  ];
  for (const [k, v] of defaults) {
    if (!db.prepare('SELECT key FROM site_settings WHERE key = ?').get(k)) {
      db.prepare('INSERT INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)').run(k, v, new Date().toISOString());
    }
  }

  return db;
}

module.exports = { getDb };
