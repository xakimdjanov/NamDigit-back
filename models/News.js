const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

module.exports = sequelize.define('News', {
  title: { type: DataTypes.STRING, allowNull: false },
  excerpt: DataTypes.STRING(500),
  body: DataTypes.TEXT,
  image: DataTypes.STRING(1000),
  videoUrl: DataTypes.STRING(1000),
  isPublished: { type: DataTypes.BOOLEAN, defaultValue: true },
  publishedAt: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
}, { tableName: 'News' });
