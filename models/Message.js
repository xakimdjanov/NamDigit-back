const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// O'quvchi <-> maktab support (koordinator) chati. Har bir o'quvchining bitta suhbati bor (studentId)
module.exports = sequelize.define('Message', {
  text: { type: DataTypes.TEXT, allowNull: true },
  fileUrl: { type: DataTypes.STRING, allowNull: true },
  fileKind: { type: DataTypes.STRING, allowNull: true },
  fileName: { type: DataTypes.STRING, allowNull: true },
  isRead: { type: DataTypes.BOOLEAN, defaultValue: false },
});
