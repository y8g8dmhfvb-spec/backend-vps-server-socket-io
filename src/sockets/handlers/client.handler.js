const adminSSEHub = require('../../modules/admin/sse.service');
const { getDb } = require('../../database/connection');

function handleClientEvents(io, socket, userRoom, adminRoom) {
  const db = getDb();

  // user:join
  socket.on('user:join', (payload = {}) => {
    const uuid = socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId || socket.id;
    const clientIp = socket.handshake.headers['x-forwarded-for']?.split(',')[0].trim() || socket.handshake.address || '127.0.0.1';

    // Verify IP block & session block
    const isBlockedIp = db.prepare('SELECT ip FROM blocked_ips WHERE ip = ?').get(clientIp);
    const existing = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    const isBlockedSession = existing && existing.is_blocked === 1;

    if (isBlockedIp || isBlockedSession) {
      socket.emit('user:blocked', { reason: 'Blocked by administrator' });
      socket.disconnect(true);
      return;
    }

    socket.join(userRoom);
    socket.join(`user_room_${uuid}`);

    const now = new Date().toISOString();
    const page = payload.currentPage || payload.page || payload.pageName || payload.current_page || payload.url || payload.userInfo?.currentPage || 'الصفحة الرئيسية';
    const country = payload.country || payload.countryCode || payload.country_code || 'SA';
    const countryCode = payload.countryCode || payload.country_code || payload.country || 'SA';
    const city = payload.city || 'Riyadh';
    const region = payload.region || 'Riyadh';
    const userAgent = payload.userAgent || payload.userInfo?.browser || socket.handshake.headers['user-agent'] || 'Unknown';

    if (existing) {
      db.prepare(`
        UPDATE users_sessions
        SET socket_id = ?, ip = ?, current_page = ?, status = ?, updated_at = ?
        WHERE uuid = ?
      `).run(socket.id, clientIp, page, 'online', now, uuid);
    } else {
      db.prepare(`
        INSERT INTO users_sessions (
          uuid, user_id, socket_id, ip, country, country_code, city, region,
          current_page, status, user_agent, is_blocked, is_archived, is_viewed,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
      `).run(uuid, uuid, socket.id, clientIp, country, countryCode, city, region, page, 'online', userAgent, now, now);
    }

    socket.emit('user:uuidAssigned', { uuid, userId: uuid });
    socket.emit('user:joined', { status: 'success', uuid, userId: uuid, page, currentPage: page });
    socket.emit('csrf:token', { token: `csrf_${uuid.slice(0, 8)}_${Date.now()}` });

    const updatedSession = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:connected', updatedSession);
  });

  // user:pageNavigation
  socket.on('user:pageNavigation', (payload = {}) => {
    const uuid = socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;
    if (!uuid) return;
    const pageName = payload.pageName || payload.page || payload.currentPage || payload.current_page || payload.url || 'الصفحة الرئيسية';
    const now = new Date().toISOString();

    db.prepare('UPDATE users_sessions SET current_page = ?, socket_id = ?, status = ?, updated_at = ? WHERE uuid = ?').run(
      pageName, socket.id, 'online', now, uuid
    );

    const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:statusUpdate', session);
    adminSSEHub.broadcastSessionUpdate(session);
    io.to(adminRoom).emit('user:pageNavigation', {
      uuid,
      userId: uuid,
      sessionId: uuid,
      page: pageName,
      currentPage: pageName,
      pageName,
      url: payload.url || payload.current_page || pageName,
      updatedAt: now,
    });
  });

  // user:statusUpdate
  socket.on('user:statusUpdate', (payload = {}) => {
    const uuid = socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;
    if (!uuid) return;
    const status = payload.status || 'online';
    const now = new Date().toISOString();

    db.prepare('UPDATE users_sessions SET status = ?, socket_id = ?, updated_at = ? WHERE uuid = ?').run(
      status, socket.id, now, uuid
    );

    const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
    io.to(adminRoom).emit('user:statusUpdate', session);
    adminSSEHub.broadcastSessionUpdate(session);
  });

  // Form submission telemetry
  const formEvents = ['booking:update', 'nafath:submitted', 'otp:received', 'pin:received', 'payment:update'];
  formEvents.forEach(evt => {
    socket.on(evt, (payload = {}) => {
      const uuid = socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;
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
    const uuid = socket.user?.uuid || socket.user?.id;
    if (uuid && socket.user?.type === 'client') {
      const now = new Date().toISOString();
      db.prepare('UPDATE users_sessions SET status = ?, updated_at = ? WHERE uuid = ?').run('offline', now, uuid);
      const session = db.prepare('SELECT * FROM users_sessions WHERE uuid = ?').get(uuid);
      if (session) {
        io.to(adminRoom).emit('user:statusUpdate', session);
    adminSSEHub.broadcastSessionUpdate(session);
      }
    }
  });
}

module.exports = { handleClientEvents };
