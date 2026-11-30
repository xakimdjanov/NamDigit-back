const sequelize = require('../config/db');

module.exports = sequelize.define('EventRegistration', {}, {
  updatedAt: false,
  indexes: [{ unique: true, fields: ['eventId', 'userId'] }],
});
