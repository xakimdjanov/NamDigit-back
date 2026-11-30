const { Notification } = require('../models');
const { pageParams, pageResult } = require('../utils/paginate');

exports.list = async (req, res) => {
  const p = pageParams(req, 30);
  const result = await Notification.findAndCountAll({ where: { userId: req.user.id }, order: [['createdAt', 'DESC']], limit: p.limit, offset: p.offset });
  res.json(pageResult(result, p));
};

exports.unread = async (req, res) => res.json({ count: await Notification.count({ where: { userId: req.user.id, isRead: false } }) });

// PUT /notifications/read { id? } — bittasi yoki hammasi
exports.read = async (req, res) => {
  await Notification.update({ isRead: true }, { where: { userId: req.user.id, isRead: false, ...(req.body.id && { id: req.body.id }) } });
  res.json({ ok: true });
};
