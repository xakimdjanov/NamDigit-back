const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

// Tizimdagi muhim amallar tarixi
module.exports = sequelize.define('AuditLog', {
  action: { type: DataTypes.STRING, allowNull: false },
  entity: DataTypes.STRING,
  entityId: DataTypes.STRING,
  details: DataTypes.JSONB,
  ip: DataTypes.STRING,
}, { updatedAt: false });
