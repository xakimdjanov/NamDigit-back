const { rateLimit } = require('express-rate-limit');

const limiter = (limit, minutes) => rateLimit({
  windowMs: minutes * 60_000,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { message: 'Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring' },
});

exports.authLimiter = limiter(60, 10);
exports.codeLimiter = limiter(15, 10);
exports.uploadLimiter = limiter(60, 10);
exports.apiLimiter = limiter(1500, 5);
