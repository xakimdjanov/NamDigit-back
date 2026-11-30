const sequelize = require('../config/db');

// Kursga biriktirilgan mentorlar
module.exports = sequelize.define('CourseMentor', {}, { timestamps: false });
