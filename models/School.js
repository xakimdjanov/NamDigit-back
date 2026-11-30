const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Maktab: koordinator ro'yxatdan o'tkazadi yoki admin qo'shadi/import qiladi
module.exports = sequelize.define('School', {
  number: { type: DataTypes.INTEGER, allowNull: false, unique: true },
  name: { type: DataTypes.STRING, allowNull: false },
  address: DataTypes.STRING,
  phone: DataTypes.STRING,
  status: { type: DataTypes.STRING, defaultValue: 'active', validate: { isIn: [['pending', 'active', 'inactive', 'rejected']] } },
  clubStatus: { type: DataTypes.STRING, defaultValue: 'preparing', validate: { isIn: [['active', 'preparing', 'inactive']] } },
});
