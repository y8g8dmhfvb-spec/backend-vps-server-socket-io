const EventEmitter = require('events');

class AdminSSEHub extends EventEmitter {
  constructor() {
    super();
    this.clients = new Set();
  }

  addClient(res) {
    this.clients.add(res);
    res.on('close', () => {
      this.clients.delete(res);
    });
  }

  broadcast(eventType, data) {
    const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of this.clients) {
      try {
        res.write(payload);
      } catch (err) {
        this.clients.delete(res);
      }
    }
  }

  broadcastLiveUpdate(update) {
    this.broadcast('live_update', update);
  }

  broadcastSessionUpdate(session) {
    this.broadcast('session_update', session);
  }
}

const adminSSEHub = new AdminSSEHub();
module.exports = adminSSEHub;
