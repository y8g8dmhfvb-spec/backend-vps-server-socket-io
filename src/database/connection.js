const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const env = require('../config/env');

let dbInstance = null;

function initDatabase() {
  if (dbInstance) return dbInstance;

  const dbPath = path.resolve(env.dbPath);
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  // Use better-sqlite3 with WAL mode for high concurrency
  let db;
  try {
    const Database = require('better-sqlite3');
    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  } catch (err) {
    console.warn('[Database] Falling back to node:sqlite:', err.message);
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(dbPath);
    try { db.exec('PRAGMA journal_mode = WAL;'); } catch (e) {}
  }

  // Schema creation: Core Support / Chat tables + Telemetry & Operations tables
  db.exec(`
    -- Core Users & Roles
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT DEFAULT 'agent' CHECK(role IN ('admin', 'agent', 'user')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Tickets & Support Conversations
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      status TEXT DEFAULT 'open' CHECK(status IN ('open', 'closed')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- Support Ticket Messages
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ticket_id INTEGER NOT NULL,
      sender_id INTEGER NOT NULL,
      content TEXT NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
    );

    -- Live Customer Sessions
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

    -- Realtime Form Submissions
    CREATE TABLE IF NOT EXISTS form_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT,
      form_type TEXT,
      payload TEXT,
      step_name TEXT,
      created_at TEXT
    );

    -- Realtime Live Chat Messages
    CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      uuid TEXT,
      session_id TEXT,
      sender TEXT,
      text TEXT,
      message TEXT,
      is_read INTEGER DEFAULT 0,
      created_at TEXT
    );

    -- System Configuration & Presets
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value TEXT,
      updated_at TEXT
    );

    -- Admin Interface Preferences
    CREATE TABLE IF NOT EXISTS admin_preferences (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_username TEXT,
      preference_key TEXT,
      preference_value TEXT,
      UNIQUE(admin_username, preference_key)
    );

    -- Blocked IP Addresses
    CREATE TABLE IF NOT EXISTS blocked_ips (
      ip TEXT PRIMARY KEY,
      reason TEXT,
      blocked_at TEXT
    );

    -- Admins Table
    CREATE TABLE IF NOT EXISTS admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE,
      password_hash TEXT,
      role TEXT DEFAULT 'superadmin',
      created_at TEXT
    );
  `);

  // Seed default admin in admins table
  const admin = db.prepare('SELECT id FROM admins WHERE username = ?').get(env.defaultAdmin.username);
  if (!admin) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(env.defaultAdmin.password, salt);
    db.prepare('INSERT INTO admins (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)').run(
      env.defaultAdmin.username, hash, 'superadmin', new Date().toISOString()
    );
  }

  // Seed default admin in users table
  const userAdmin = db.prepare('SELECT id FROM users WHERE username = ?').get(env.defaultAdmin.username);
  if (!userAdmin) {
    const salt = bcrypt.genSaltSync(10);
    const hash = bcrypt.hashSync(env.defaultAdmin.password, salt);
    db.prepare('INSERT INTO users (username, password_hash, role) VALUES (?, ?, ?)').run(
      env.defaultAdmin.username, hash, 'admin'
    );
  }

  // Seed site settings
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

  
  // Auto-migration for schema upgrades
  try {
    db.exec('ALTER TABLE chat_messages ADD COLUMN message TEXT;');
  } catch (e) {
    // Column already exists or table freshly created
  }

  dbInstance = db;
  return dbInstance;
}

const db = initDatabase();

module.exports = db;
module.exports.getDb = () => dbInstance || initDatabase();
