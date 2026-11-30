const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('LoginHistory', {
  app: { type: DataTypes.STRING, validate: { isIn: [['site', 'admin']] } },
  success: { type: DataTypes.BOOLEAN, defaultValue: true },
  ip: DataTypes.STRING,
  device: DataTypes.STRING,
  userAgent: DataTypes.STRING(500),
}, { updatedAt: false });
