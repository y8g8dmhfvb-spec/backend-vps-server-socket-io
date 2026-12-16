const { getDb } = require('../../database/connection');

function handleChatEvents(io, socket, adminRoom) {
  const db = getDb();

  // 1. استرجاع سجل المحادثة السابقة للعميل (user:getChatHistory -> chat:history)
  const emitHistory = (payload = {}) => {
    const uuid =
      socket.user?.type === 'admin'
        ? payload.uuid || payload.userId
        : socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;

    if (!uuid) return;

    try {
      const history = db
        .prepare(
          'SELECT id, uuid, sender, text, message, created_at FROM chat_messages WHERE uuid = ? ORDER BY id ASC LIMIT 200'
        )
        .all(uuid);

      socket.emit('chat:history', {
        uuid,
        userId: uuid,
        messages: history.map((row) => ({
          id: row.id,
          uuid: row.uuid,
          sender: row.sender,
          text: row.text || row.message,
          message: row.message || row.text,
          createdAt: row.created_at,
        })),
      });
    } catch (err) {
      console.error('[Chat History Error]:', err.message);
    }
  };

  socket.on('user:getChatHistory', emitHistory);
  socket.on('admin:getChatHistory', emitHistory);

  // 2. حالة الكتابة ثنائية الاتجاه (user:typingStatus)
  socket.on('user:typingStatus', (payload = {}) => {
    const isAdmin = socket.user?.type === 'admin';
    const isTyping = Boolean(payload.isTyping);

    if (isAdmin) {
      const targetUuid = payload.uuid || payload.userId || payload.targetUuid;
      if (!targetUuid) return;

      io.to(`user_${targetUuid}`).to(`user_room_${targetUuid}`).emit('user:typingStatus', {
        uuid: targetUuid,
        sender: 'admin',
        isTyping,
      });
    } else {
      const uuid = socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;
      if (!uuid) return;

      io.to(adminRoom).emit('user:typingStatus', {
        uuid,
        userId: uuid,
        sender: 'client',
        isTyping,
      });
    }
  });

  // 3. تبادل الرسائل الحية وتخزينها في SQLite (chat:message)
  socket.on('chat:message', (payload = {}) => {
    const isAdmin = socket.user?.type === 'admin';
    const text = (payload.message || payload.text || '').trim();
    if (!text) return;

    const targetUuid = isAdmin
      ? payload.targetUuid || payload.userId || payload.uuid
      : socket.user?.uuid || socket.user?.id || payload.uuid || payload.userId;

    if (!targetUuid) return;

    const sender = isAdmin ? 'admin' : 'client';
    const now = new Date().toISOString();

    try {
      const info = db
        .prepare(
          'INSERT INTO chat_messages (uuid, sender, text, message, created_at) VALUES (?, ?, ?, ?, ?)'
        )
        .run(targetUuid, sender, text, text, now);

      const messagePacket = {
        id: info.lastInsertRowid,
        uuid: targetUuid,
        userId: targetUuid,
        sender,
        text,
        message: text,
        createdAt: now,
        timestamp: Date.now(),
      };

      // إرسال الرسالة لغرفة العميل المستهدف وغرفة المشرفين
      io.to(`user_${targetUuid}`).to(`user_room_${targetUuid}`).emit('chat:message', messagePacket);
      io.to(adminRoom).emit('chat:message', messagePacket);
    } catch (err) {
      console.error('[Chat Message Error]:', err.message);
    }
  });
}

module.exports = { handleChatEvents };
