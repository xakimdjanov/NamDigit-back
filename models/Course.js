const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const STATUSES = ['draft', 'published', 'enrollment_open', 'in_progress', 'completed', 'archived'];

const Course = sequelize.define('Course', {
  title: {
    type: DataTypes.STRING,
    allowNull: false,
    validate: {
      notNull: { msg: 'Kurs nomi kiritilishi shart' },
      notEmpty: { msg: 'Kurs nomi bo‘sh bo‘lishi mumkin emas' },
    },
  },
  description: DataTypes.TEXT,
  cover: DataTypes.STRING,
  level: { type: DataTypes.STRING, defaultValue: 'beginner', validate: { isIn: [['beginner', 'intermediate', 'advanced']] } },
  durationWeeks: DataTypes.INTEGER,
  startsAt: DataTypes.DATEONLY,
  status: { type: DataTypes.STRING, defaultValue: 'draft', validate: { isIn: [STATUSES] } },
  requiresApproval: { type: DataTypes.BOOLEAN, defaultValue: false },
});

Course.STATUSES = STATUSES;
Course.VISIBLE = ['published', 'enrollment_open', 'in_progress', 'completed'];
module.exports = Course;
