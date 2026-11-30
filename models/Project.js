const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// O'quvchi loyihasi: admin tasdiqlagach public sahifada ko'rinadi
module.exports = sequelize.define('Project', {
  title: { type: DataTypes.STRING, allowNull: false },
  summary: DataTypes.STRING(500),
  description: DataTypes.TEXT,
  authors: { type: DataTypes.JSONB, defaultValue: [] },
  technologies: { type: DataTypes.JSONB, defaultValue: [] },
  githubUrl: DataTypes.STRING(1000),
  demoUrl: DataTypes.STRING(1000),
  images: { type: DataTypes.JSONB, defaultValue: [] },
  status: { type: DataTypes.STRING, defaultValue: 'draft', validate: { isIn: [['draft', 'pending', 'approved', 'rejected']] } },
  rejectReason: DataTypes.TEXT,
});
