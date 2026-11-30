const { Setting } = require('../models');

const DEFAULTS = { verificationMethod: 'email', studentApproval: false };
const cache = new Map();

exports.get = async (key) => {
  if (cache.has(key)) return cache.get(key);
  const row = await Setting.findByPk(key);
  const value = row ? row.value : DEFAULTS[key];
  cache.set(key, value);
  return value;
};

exports.set = async (key, value) => {
  await Setting.upsert({ key, value });
  cache.set(key, value);
};

// Amaldagi tasdiqlash usuli: telegram faqat bot ishlayotgan bo'lsa
exports.verificationMethod = async () => {
  const { getBotUsername } = require('../bot/bot');
  const method = await exports.get('verificationMethod');
  return method === 'telegram' && getBotUsername() ? 'telegram' : 'email';
};
