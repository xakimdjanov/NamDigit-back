const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Dastur yo'nalishi (Digital Academy, AI Academy, ...)
module.exports = sequelize.define('Program', {
  slug: { type: DataTypes.STRING, allowNull: false, unique: true },
  name: { type: DataTypes.STRING, allowNull: false },
  short: DataTypes.STRING,
  description: DataTypes.TEXT,
  icon: { type: DataTypes.STRING, defaultValue: 'Code2' },
  color: { type: DataTypes.STRING, defaultValue: '#0071E3' },
  order: { type: DataTypes.INTEGER, defaultValue: 0 },
});
