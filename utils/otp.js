const crypto = require('crypto');
const { Otp } = require('../models');
const { httpError } = require('./http');

// Yangi kod yaratadi (1 daqiqada 1 marta)
exports.issue = async (userId, purpose) => {
  const last = await Otp.findOne({ where: { userId, purpose }, order: [['createdAt', 'DESC']] });
  if (last && Date.now() - last.createdAt.getTime() < 60_000)
    throw httpError(429, 'Yangi kod so‘rash uchun 1 daqiqa kuting');
  const code = String(crypto.randomInt(100000, 1000000));
  await Otp.create({ userId, purpose, code, expiresAt: new Date(Date.now() + 10 * 60_000) });
  return code;
};

exports.check = async (userId, purpose, code) => {
  const otp = await Otp.findOne({ where: { userId, purpose, used: false }, order: [['createdAt', 'DESC']] });
  if (!otp || otp.expiresAt < new Date()) throw httpError(400, 'Kod topilmadi yoki muddati o‘tgan');
  if (otp.attempts >= 5) throw httpError(429, 'Urinishlar tugadi, yangi kod so‘rang');
  if (otp.code !== String(code || '').trim()) {
    await otp.increment('attempts');
    throw httpError(400, 'Kod noto‘g‘ri');
  }
  await otp.update({ used: true });
};
