const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const STATUSES = ['submitted', 'under_review', 'revision_required', 'accepted'];

const Submission = sequelize.define('Submission', {
  status: { type: DataTypes.STRING, defaultValue: 'submitted', validate: { isIn: [STATUSES] } },
  text: DataTypes.TEXT,
  githubUrl: DataTypes.STRING(1000),
  figmaUrl: DataTypes.STRING(1000),
  videoUrl: DataTypes.STRING(1000),
  fileUrl: DataTypes.STRING(1000),
  imageUrl: DataTypes.STRING(1000),
  answers: DataTypes.JSONB,
  score: DataTypes.INTEGER,
  feedback: DataTypes.TEXT,
  attempts: { type: DataTypes.INTEGER, defaultValue: 1 },
  reviewedAt: DataTypes.DATE,
}, { indexes: [{ unique: true, fields: ['assignmentId', 'userId'] }] });

Submission.STATUSES = STATUSES;
module.exports = Submission;
