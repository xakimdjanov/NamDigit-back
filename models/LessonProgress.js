const sequelize = require('../config/db');

// Tugatilgan darslar
module.exports = sequelize.define('LessonProgress', {}, {
  updatedAt: false,
  indexes: [{ unique: true, fields: ['userId', 'lessonId'] }],
});
