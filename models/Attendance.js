const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('Attendance', {
  present: { type: DataTypes.BOOLEAN, defaultValue: true },
}, { tableName: 'Attendance', indexes: [{ unique: true, fields: ['meetingId', 'userId'] }] });
