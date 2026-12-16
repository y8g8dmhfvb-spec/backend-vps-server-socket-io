require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT || '3001', 10),
  nodeEnv: process.env.NODE_ENV || 'production',
  jwtSecret: process.env.JWT_SECRET || process.env.ADMIN_JWT_SECRET || 'tameni_secure_jwt_secret_vps_2026',
  allowedOrigin: process.env.ALLOWED_ORIGIN || process.env.CORS_ORIGINS || '*',
  dbPath: process.env.DB_FILE_PATH || './data/tameni_backend.sqlite',
  defaultAdmin: {
    username: process.env.DEFAULT_ADMIN_USERNAME || 'admin',
    password: process.env.DEFAULT_ADMIN_PASSWORD || 'tameni_admin_password_2026',
  },
  rateLimit: {
    windowMs: 15 * 60 * 1000,
    max: parseInt(process.env.RATE_LIMIT_MAX || '200', 10),
  },
};
