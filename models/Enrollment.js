const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('Enrollment', {
  status: { type: DataTypes.STRING, defaultValue: 'pending', validate: { isIn: [['pending', 'approved', 'rejected']] } },
  decidedAt: DataTypes.DATE,
}, { indexes: [{ unique: true, fields: ['userId', 'courseId'] }] });
