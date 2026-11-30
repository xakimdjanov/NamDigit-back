const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Maktab IT klubi uchrashuvi
module.exports = sequelize.define('ClubMeeting', {
  title: { type: DataTypes.STRING, allowNull: false },
  date: { type: DataTypes.DATE, allowNull: false },
  location: DataTypes.STRING,
  notes: DataTypes.TEXT,
});
