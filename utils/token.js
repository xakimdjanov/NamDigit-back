const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { RefreshToken } = require('../models');

const secret = () => process.env.JWT_SECRET;
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const REFRESH_DAYS = Number(process.env.REFRESH_DAYS || 30);

// Qisqa muddatli access token
exports.signToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, secret(), { expiresIn: process.env.JWT_EXPIRES || '15m' });

// Ro'yxatdan o'tishni tasdiqlash uchun vaqtinchalik token
exports.signVerifyToken = (user) => jwt.sign({ id: user.id, purpose: 'verify' }, secret(), { expiresIn: '2h' });

exports.verify = (token) => jwt.verify(token, secret());

// Yangi refresh token (bazada faqat hash)
exports.issueRefresh = async (user, device) => {
  const token = crypto.randomBytes(48).toString('hex');
  await RefreshToken.create({ userId: user.id, tokenHash: hash(token), device, expiresAt: new Date(Date.now() + REFRESH_DAYS * 864e5) });
  return token;
};

// Rotation: eski token bekor qilinadi, yangisi beriladi.
// Bekor qilingan token qayta ishlatilsa — o'g'irlangan deb hisoblanib, barcha sessiyalar yopiladi
exports.rotateRefresh = async (token) => {
  const row = await RefreshToken.findOne({ where: { tokenHash: hash(String(token || '')) } });
  if (!row) return null;
  if (row.revokedAt) {
    await RefreshToken.update({ revokedAt: new Date() }, { where: { userId: row.userId, revokedAt: null } });
    return null;
  }
  if (row.expiresAt < new Date()) return null;
  await row.update({ revokedAt: new Date() });
  return row;
};

exports.revokeRefresh = (token) =>
  RefreshToken.update({ revokedAt: new Date() }, { where: { tokenHash: hash(String(token || '')), revokedAt: null } });

exports.revokeAll = (userId) => RefreshToken.update({ revokedAt: new Date() }, { where: { userId, revokedAt: null } });
