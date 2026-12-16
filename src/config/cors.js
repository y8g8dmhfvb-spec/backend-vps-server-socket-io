const env = require('./env');

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || env.allowedOrigin === '*' || env.allowedOrigin.includes(origin)) {
      callback(null, true);
    } else {
      const allowedList = env.allowedOrigin.split(',').map(s => s.trim());
      if (allowedList.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, true); // Allow dev fallback
      }
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
};

module.exports = corsOptions;
