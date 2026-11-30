const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Koordinatorning oylik hisoboti
module.exports = sequelize.define('MonthlyReport', {
  month: { type: DataTypes.STRING, allowNull: false }, // YYYY-MM
  summary: { type: DataTypes.TEXT, allowNull: false },
  stats: DataTypes.JSONB,
}, { indexes: [{ unique: true, fields: ['schoolId', 'month'] }] });
