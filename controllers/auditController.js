const { Op } = require('sequelize');
const { AuditLog, User } = require('../models');
const { pageParams, pageResult } = require('../utils/paginate');

// GET /audit?action=&entity=&userId=&from=&to=
exports.list = async (req, res) => {
  const { action, entity, userId, from, to } = req.query;
  const where = { ...(action && { action }), ...(entity && { entity }), ...(userId && { userId }) };
  if (from || to) where.createdAt = { ...(from && { [Op.gte]: new Date(from) }), ...(to && { [Op.lte]: new Date(`${to}T23:59:59`) }) };
  const p = pageParams(req, 50);
  const result = await AuditLog.findAndCountAll({
    where, include: { model: User, attributes: ['id', 'fullName', 'role'] }, order: [['createdAt', 'DESC']], limit: p.limit, offset: p.offset,
  });
  res.json(pageResult(result, p));
};
