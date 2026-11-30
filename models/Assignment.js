const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// type: test — savollar (avtomatik baholanadi), task — masala/amaliy topshiriq (mentor/support tekshiradi)
module.exports = sequelize.define('Assignment', {
  title: { type: DataTypes.STRING, allowNull: false },
  description: DataTypes.TEXT,
  type: { type: DataTypes.STRING, allowNull: false, defaultValue: 'task', validate: { isIn: [['test', 'task']] } },
  questions: { type: DataTypes.JSONB, defaultValue: [] }, // [{ text, options: [], correct }]
  answer: DataTypes.TEXT, // masala uchun kutilgan javob (ixtiyoriy, avtomatik tekshiruv)
  maxScore: { type: DataTypes.INTEGER, defaultValue: 100 },
  deadline: DataTypes.DATE,
  criteria: DataTypes.TEXT,
  submissionTypes: { type: DataTypes.JSONB, defaultValue: ['text'] }, // text, github, figma, file, image, video
  reminderSent: { type: DataTypes.BOOLEAN, defaultValue: false },
});
