const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('Otp', {
  purpose: { type: DataTypes.STRING, allowNull: false, validate: { isIn: [['verify', 'reset']] } },
  code: { type: DataTypes.STRING, allowNull: false },
  expiresAt: { type: DataTypes.DATE, allowNull: false },
  attempts: { type: DataTypes.INTEGER, defaultValue: 0 },
  used: { type: DataTypes.BOOLEAN, defaultValue: false },
});
