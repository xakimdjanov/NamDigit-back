const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// pending — koordinator e'lon qilish uchun ariza yuborgan
module.exports = sequelize.define('Event', {
  title: { type: DataTypes.STRING, allowNull: false },
  description: DataTypes.TEXT,
  type: { type: DataTypes.STRING, defaultValue: 'event', validate: { isIn: [['event', 'hackathon', 'masterclass', 'meetup', 'challenge']] } },
  startsAt: { type: DataTypes.DATE, allowNull: false },
  endsAt: DataTypes.DATE,
  location: DataTypes.STRING,
  image: DataTypes.STRING(1000),
  capacity: DataTypes.INTEGER,
  status: { type: DataTypes.STRING, defaultValue: 'upcoming', validate: { isIn: [['pending', 'upcoming', 'finished', 'cancelled']] } },
  results: DataTypes.TEXT,
});
