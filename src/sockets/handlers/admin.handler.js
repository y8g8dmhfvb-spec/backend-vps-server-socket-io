const { getDb } = require('../../database/connection');

function handleAdminEvents(io, socket, adminRoom) {
  const db = getDb();
  socket.join(adminRoom);

  const emitSessions = () => {
    const sessions = db.prepare('SELECT * FROM users_sessions ORDER BY updated_at DESC').all();
    socket.emit('admin:sessions', { users: sessions });
    socket.emit('admin:usersWithSubmissions', { users: sessions });
  };

  socket.on('admin:getConnectedUsers', emitSessions);
  socket.on('admin:getUsersWithSubmissions', emitSessions);

  // admin:redirectUser
  socket.on('admin:redirectUser', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    const page = payload.page || payload.route || payload.targetPage || '/';
    const pageName = payload.pageName || page;
    if (!uuid) return;

    // Send routing command to client's room
    io.to(`user_${uuid}`).emit('admin:redirect', { page, route: page, targetPage: page, pageName });
    io.to(`user_room_${uuid}`).emit('admin:redirect', { page, route: page, pageName });
    io.to(`user_${uuid}`).emit('supervisor:routing_command', { page, route: page, pageName });
    io.to(`user_room_${uuid}`).emit('supervisor:routing_command', { page, route: page, pageName });

    const now = new Date().toISOString();
    db.prepare('UPDATE users_sessions SET current_page = ?, updated_at = ? WHERE uuid = ?').run(pageName, now, uuid);
    const updated = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:statusUpdate', updated);
  });

  // admin:blockUser & admin:unblockIp
  socket.on('admin:blockUser', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    const ip = payload.ip;
    const now = new Date().toISOString();

    if (uuid) {
      db.prepare('UPDATE users_sessions SET is_blocked = 1, updated_at = ? WHERE uuid = ?').run(now, uuid);
      io.to(`user_${uuid}`).emit('user:blocked', { reason: 'Blocked by admin' });
      io.to(`user_room_${uuid}`).emit('user:blocked', { reason: 'Blocked by admin' });
    }
    if (ip) {
      db.prepare('INSERT OR REPLACE INTO blocked_ips (ip, reason, blocked_at) VALUES (?, ?, ?)').run(ip, payload.reason || 'Admin block', now);
    }
    socket.emit('admin:blockUser:success', { uuid, ip });
    io.to(adminRoom).emit('admin:userBlocked', { uuid, ip });
  });

  socket.on('admin:unblockIp', (payload = {}) => {
    const ip = payload.ip;
    if (ip) {
      db.prepare('DELETE FROM blocked_ips WHERE ip = ?').run(ip);
      db.prepare('UPDATE users_sessions SET is_blocked = 0 WHERE ip = ?').run(ip);
      socket.emit('admin:unblockIp:success', { ip });
      socket.emit('admin:blockedIps:unblocked', { ip });
    }
  });

  socket.on('admin:getBlockedIps', () => {
    const ips = db.prepare('SELECT * FROM blocked_ips ORDER BY blocked_at DESC').all();
    socket.emit('admin:blockedIps', { ips });
  });

  // admin:archiveUser & admin:unarchiveUser
  socket.on('admin:archiveUser', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    if (uuid) {
      db.prepare('UPDATE users_sessions SET is_archived = 1, updated_at = ? WHERE uuid = ?').run(new Date().toISOString(), uuid);
      const updated = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
      socket.emit('admin:userArchived', updated);
    }
  });

  socket.on('admin:unarchiveUser', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    if (uuid) {
      db.prepare('UPDATE users_sessions SET is_archived = 0, updated_at = ? WHERE uuid = ?').run(new Date().toISOString(), uuid);
      const updated = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
      socket.emit('admin:userUnarchived', updated);
    }
  });

  socket.on('admin:getArchivedUsers', () => {
    const archived = db.prepare('SELECT * FROM users_sessions WHERE is_archived = 1 ORDER BY updated_at DESC').all();
    socket.emit('admin:archivedUsers', { users: archived });
  });

  // admin:markUserAsViewed
  socket.on('admin:markUserAsViewed', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    if (uuid) {
      db.prepare('UPDATE users_sessions SET is_viewed = 1, updated_at = ? WHERE uuid = ?').run(new Date().toISOString(), uuid);
      const updated = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
      socket.emit('admin:userViewed', updated);
    }
  });

  // admin:deleteUserSession & clearAllData
  socket.on('admin:deleteUserSession', (payload = {}) => {
    const uuid = payload.uuid || payload.userId;
    if (uuid) {
      db.prepare('DELETE FROM users_sessions WHERE uuid = ?').run(uuid);
      socket.emit('admin:deleteConnectedUser:success', { uuid });
      emitSessions();
    }
  });

  socket.on('admin:deleteMultipleUserSessions', (payload = {}) => {
    const uuids = payload.uuids || [];
    const stmt = db.prepare('DELETE FROM users_sessions WHERE uuid = ?');
    for (const u of uuids) stmt.run(u);
    emitSessions();
  });

  socket.on('admin:clearAllData', () => {
    db.prepare('DELETE FROM users_sessions').run();
    db.prepare('DELETE FROM form_submissions').run();
    db.prepare('DELETE FROM chat_messages').run();
    socket.emit('admin:clearAllData:success');
    emitSessions();
  });

  // Settings & Preferences
  socket.on('admin:getSiteSettings', () => {
    const rows = db.prepare('SELECT key, value FROM site_settings').all();
    const settings = {};
    for (const r of rows) settings[r.key] = r.value;
    socket.emit('admin:siteSettings', { settings });
  });

  socket.on('admin:updateSiteSettings', (payload = {}) => {
    if (payload.key) {
      const valStr = typeof payload.value === 'object' ? JSON.stringify(payload.value) : String(payload.value);
      db.prepare('INSERT OR REPLACE INTO site_settings (key, value, updated_at) VALUES (?, ?, ?)').run(
        payload.key, valStr, new Date().toISOString()
      );
      const rows = db.prepare('SELECT key, value FROM site_settings').all();
      const settings = {};
      for (const r of rows) settings[r.key] = r.value;
      io.to(adminRoom).emit('admin:siteSettings', { settings });
    }
  });

  socket.on('admin:getPreferences', () => {
    const prefs = db.prepare("SELECT preference_key as key, preference_value as value FROM admin_preferences WHERE admin_username = 'admin'").all();
    socket.emit('admin:preferences', { preferences: prefs });
  });

  socket.on('admin:addPreference', (payload = {}) => {
    if (payload.key) {
      db.prepare("INSERT OR REPLACE INTO admin_preferences (admin_username, preference_key, preference_value) VALUES ('admin', ?, ?)").run(payload.key, String(payload.value));
      const prefs = db.prepare("SELECT preference_key as key, preference_value as value FROM admin_preferences WHERE admin_username = 'admin'").all();
      socket.emit('admin:preferences', { preferences: prefs });
    }
  });

  socket.on('admin:removePreference', (payload = {}) => {
    if (payload.key) {
      db.prepare("DELETE FROM admin_preferences WHERE admin_username = 'admin' AND preference_key = ?").run(payload.key);
      const prefs = db.prepare("SELECT preference_key as key, preference_value as value FROM admin_preferences WHERE admin_username = 'admin'").all();
      socket.emit('admin:preferences', { preferences: prefs });
    }
  });

  socket.on('admin:getLabSpStates', () => {
    socket.emit('admin:labSpStates', { states: {} });
  });

  socket.on('admin:labSpCommand', (payload = {}) => {
    socket.emit('admin:labSpCommand:success', {
      uuid: payload.uuid,
      action: payload.action,
      timestamp: new Date().toISOString(),
    });
  });
}

module.exports = { handleAdminEvents };
