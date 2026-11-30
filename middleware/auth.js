const { User } = require('../models');
const { verify } = require('../utils/token');

const readToken = (req) => req.headers.authorization?.split(' ')[1];

const load = (purpose) => async (req, res, next) => {
  const token = readToken(req);
  if (!token) return res.status(401).json({ message: 'Avtorizatsiya talab qilinadi' });
  let payload;
  try {
    payload = verify(token);
  } catch {
    return res.status(401).json({ message: 'Sessiya muddati tugagan, qaytadan kiring' });
  }
  if ((payload.purpose || 'access') !== purpose) return res.status(401).json({ message: 'Token yaroqsiz' });
  const user = await User.findByPk(payload.id);
  if (!user) return res.status(401).json({ message: 'Foydalanuvchi topilmadi' });
  if (purpose === 'access' && user.status !== 'active')
    return res.status(401).json({ message: 'Hisobingiz faol emas' });
  req.user = user;
  next();
};

// Oddiy kirgan foydalanuvchi
exports.protect = load('access');
// Ro'yxatdan o'tishni tasdiqlash bosqichi
exports.protectVerify = load('verify');

exports.allow = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: 'Ruxsat yo‘q' });

exports.isStaff = (user) => User.STAFF.includes(user.role);

// Token bo'lsa foydalanuvchini aniqlaydi, bo'lmasa davom etadi (public sahifalar uchun)
exports.optionalAuth = async (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return next();
  try {
    const payload = verify(token);
    if (!payload.purpose) {
      const user = await User.findByPk(payload.id);
      if (user?.status === 'active') req.user = user;
    }
  } catch { /* token yaroqsiz — mehmon sifatida */ }
  next();
};
