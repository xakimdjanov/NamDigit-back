const { News } = require('../models');
const crud = require('../utils/crud');
const { httpError } = require('../utils/http');

const base = crud(News, { name: 'Yangilik', fields: ['title', 'excerpt', 'body', 'image', 'videoUrl', 'isPublished', 'publishedAt'], order: [['publishedAt', 'DESC']], search: ['title'] });

exports.list = base.list;
exports.create = base.create;
exports.update = base.update;
exports.remove = base.remove;

// Ochiq: faqat e'lon qilinganlar
exports.publicList = async (req, res) =>
  res.json(await News.findAll({ where: { isPublished: true }, order: [['publishedAt', 'DESC']], limit: Math.min(Number(req.query.limit) || 50, 100) }));

exports.publicOne = async (req, res) => {
  const n = await News.findOne({ where: { id: req.params.id, isPublished: true } });
  if (!n) throw httpError(404, 'Yangilik topilmadi');
  res.json(n);
};
