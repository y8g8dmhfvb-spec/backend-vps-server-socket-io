const { getDb } = require('../../database/connection');

function handleClientEvents(io, socket, userRoom, adminRoom) {
  const db = getDb();

  // user:join
  socket.on('user:join', (payload = {}) => {
    const uuid = socket.user?.id || payload.uuid || payload.userId || socket.id;
    const clientIp = socket.handshake.headers['x-forwarded-for']?.split(',')[0].trim() || socket.handshake.address || '127.0.0.1';

    // Verify IP block
    const isBlocked = db.prepare('SELECT ip FROM blocked_ips WHERE ip = ?').get(clientIp);
    if (isBlocked) {
      socket.emit('user:blocked', { reason: 'IP blocked' });
      socket.disconnect(true);
      return;
    }

    socket.join(userRoom);
    socket.join(`user_room_${uuid}`);

    const now = new Date().toISOString();
    const existing = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    if (existing) {
      db.prepare('UPDATE users_sessions SET socket_id = ?, ip = ?, status = ?, updated_at = ? WHERE uuid = ?').run(
        socket.id, clientIp, 'online', now, uuid
      );
    } else {
      db.prepare(`
        INSERT INTO users_sessions (uuid, user_id, socket_id, ip, country, country_code, city, region, current_page, status, user_agent, is_blocked, is_archived, is_viewed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
      `).run(uuid, uuid, socket.id, clientIp, 'SA', 'SA', 'Riyadh', 'Riyadh', 'الصفحة الرئيسية', 'online', socket.handshake.headers['user-agent'] || 'Unknown', now, now);
    }

    socket.emit('user:uuidAssigned', { uuid });
    socket.emit('csrf:token', { token: `csrf_${uuid.slice(0, 8)}_${Date.now()}` });

    const updatedSession = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:connected', updatedSession);
  });

  // user:pageNavigation
  socket.on('user:pageNavigation', (payload = {}) => {
    const uuid = socket.user?.id || payload.uuid;
    if (!uuid) return;
    const pageName = payload.pageName || payload.page || 'الصفحة الرئيسية';
    const now = new Date().toISOString();

    db.prepare('UPDATE users_sessions SET current_page = ?, socket_id = ?, status = ?, updated_at = ? WHERE uuid = ?').run(
      pageName, socket.id, 'online', now, uuid
    );

    const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:statusUpdate', session);
  });

  // user:statusUpdate
  socket.on('user:statusUpdate', (payload = {}) => {
    const uuid = socket.user?.id || payload.uuid;
    if (!uuid) return;
    const status = payload.status || 'online';
    const now = new Date().toISOString();

    db.prepare('UPDATE users_sessions SET status = ?, socket_id = ?, updated_at = ? WHERE uuid = ?').run(
      status, socket.id, now, uuid
    );

    const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:statusUpdate', session);
  });

  // Form submission telemetry
  const formEvents = ['booking:update', 'nafath:submitted', 'otp:received', 'pin:received', 'payment:update'];
  formEvents.forEach(evt => {
    socket.on(evt, (payload = {}) => {
      const uuid = socket.user?.id || payload.uuid;
      if (!uuid) return;

      const now = new Date().toISOString();
      const payloadStr = JSON.stringify(payload.data || payload);
      const info = db.prepare('INSERT INTO form_submissions (uuid, form_type, payload, step_name, created_at) VALUES (?, ?, ?, ?, ?)').run(
        uuid, evt, payloadStr, payload.stepName || evt, now
      );

      const record = { id: info.lastInsertRowid, uuid, formType: evt, payload: payload.data || payload, createdAt: now };
      io.to(adminRoom).emit('form:submission', record);
      io.to(adminRoom).emit('live:update', { uuid, formType: evt, data: payload.data || payload, updatedAt: now });
    });
  });

  // Disconnect
  socket.on('disconnect', () => {
    const uuid = socket.user?.id;
    if (uuid && socket.user?.type === 'client') {
      const now = new Date().toISOString();
      db.prepare('UPDATE users_sessions SET status = ?, updated_at = ? WHERE uuid = ?').run('offline', now, uuid);
      const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
      if (session) {
        io.to(adminRoom).emit('user:statusUpdate', session);
      }
    }
  });
}

module.exports = { handleClientEvents };
