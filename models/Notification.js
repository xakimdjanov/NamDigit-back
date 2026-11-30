const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('Notification', {
  type: { type: DataTypes.STRING, defaultValue: 'info' },
  title: { type: DataTypes.STRING, allowNull: false },
  body: DataTypes.TEXT,
  link: DataTypes.STRING,
  isRead: { type: DataTypes.BOOLEAN, defaultValue: false },
}, { updatedAt: false, indexes: [{ fields: ['userId', 'isRead'] }] });
