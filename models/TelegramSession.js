const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Sayt -> bot: telefon raqamni tasdiqlash sessiyasi
// verify — ro'yxatdan o'tishda tasdiqlash, link — profildan telefonni ulash
module.exports = sequelize.define('TelegramSession', {
  token: { type: DataTypes.STRING, allowNull: false, unique: true },
  purpose: { type: DataTypes.STRING, defaultValue: 'verify', validate: { isIn: [['verify', 'link']] } },
  status: { type: DataTypes.STRING, defaultValue: 'pending', validate: { isIn: [['pending', 'confirmed', 'used']] } },
  telegramId: DataTypes.STRING,
  expiresAt: { type: DataTypes.DATE, allowNull: false },
});
