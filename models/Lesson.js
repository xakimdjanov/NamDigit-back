const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Dars: matn, video, PDF, tashqi resurslar, kod namunasi
module.exports = sequelize.define('Lesson', {
  title: { type: DataTypes.STRING, allowNull: false },
  summary: DataTypes.STRING(500),
  content: DataTypes.TEXT,
  videoUrl: DataTypes.STRING(1000),
  pdfUrl: DataTypes.STRING(1000),
  links: { type: DataTypes.JSONB, defaultValue: [] }, // [{ title, url }]
  code: DataTypes.TEXT,
  codeLang: DataTypes.STRING,
  durationMin: DataTypes.INTEGER,
  order: { type: DataTypes.INTEGER, defaultValue: 0 },
});
