const { getDb } = require('../../database/connection');

function handleChatEvents(io, socket, adminRoom) {
  const db = getDb();

  // chat:message
  socket.on('chat:message', (data = {}) => {
    const uuid = data.uuid || socket.user?.id;
    const text = (data.text || data.message || '').trim();
    if (!uuid || !text) return;

    const sender = data.sender || (socket.user?.type === 'admin' ? 'admin' : 'user');
    const now = new Date().toISOString();

    const info = db.prepare('INSERT INTO chat_messages (uuid, session_id, sender, text, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)').run(
      uuid, data.sessionId || uuid, sender, text, now
    );

    const messageObj = {
      id: info.lastInsertRowid,
      uuid,
      sessionId: data.sessionId || uuid,
      sender,
      text,
      isRead: 0,
      createdAt: now,
      timestamp: Date.now(),
    };

    // Broadcast to user room & admin control room
    io.to(`user_${uuid}`).emit('chat:message', messageObj);
    io.to(`user_room_${uuid}`).emit('chat:message', messageObj);
    io.to(adminRoom).emit('chat:message', messageObj);
  });

  // chat:sendMessage (generic fallback)
  socket.on('chat:sendMessage', (data = {}) => {
    if (!data?.text || typeof data.text !== 'string') return;
    const text = data.text.trim();
    const userRoom = `user_${socket.user.id}`;
    io.to(userRoom).emit('chat:newMessage', {
      senderId: socket.user.id,
      text,
      timestamp: Date.now(),
    });
  });

  // typingStatus
  socket.on('user:typingStatus', (payload = {}) => {
    const uuid = socket.user?.id || payload.uuid;
    if (!uuid) return;
    io.to(adminRoom).emit('user:typingStatus', { uuid, isTyping: !!payload.isTyping });
  });

  socket.on('admin:typingStatus', (payload = {}) => {
    const uuid = payload.uuid;
    if (!uuid) return;
    io.to(`user_${uuid}`).emit('admin:typingStatus', { isTyping: !!payload.isTyping });
    io.to(`user_room_${uuid}`).emit('admin:typingStatus', { isTyping: !!payload.isTyping });
  });

  // getChatHistory
  const handleHistory = (payload = {}) => {
    const uuid = payload.uuid || socket.user?.id;
    if (!uuid) return;
    const rows = db.prepare('SELECT * FROM chat_messages WHERE uuid = ? ORDER BY id ASC').all(uuid);
    socket.emit('chat:history', { uuid, messages: rows });
  };

  socket.on('user:getChatHistory', handleHistory);
  socket.on('admin:getChatHistory', handleHistory);
}

module.exports = { handleChatEvents };
