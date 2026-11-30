const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Refresh token (faqat hash saqlanadi), rotation bilan
module.exports = sequelize.define('RefreshToken', {
  tokenHash: { type: DataTypes.STRING, allowNull: false, unique: true },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
  revokedAt: DataTypes.DATE,
  device: DataTypes.STRING,
}, { updatedAt: false });
