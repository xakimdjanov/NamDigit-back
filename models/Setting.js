const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Tizim sozlamalari (kalit — qiymat), masalan verificationMethod: email | telegram
module.exports = sequelize.define('Setting', {
  key: { type: DataTypes.STRING, primaryKey: true },
  value: DataTypes.JSONB,
}, { timestamps: false });
