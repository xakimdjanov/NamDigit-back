const { Module } = require('../models');
const { httpError } = require('../utils/http');
const access = require('../utils/access');
const audit = require('../utils/audit');
const pick = require('../utils/pick');

const load = async (req) => {
  const mod = await Module.findByPk(req.params.id);
  if (!mod) throw httpError(404, 'Modul topilmadi');
  await access.assertManageCourse(req.user, mod.courseId);
  return mod;
};

exports.create = async (req, res) => {
  await access.assertManageCourse(req.user, req.body.courseId);
  const mod = await Module.create(pick(req.body, ['title', 'order', 'courseId']));
  audit(req, 'create', 'Module', mod.id, { title: mod.title });
  res.status(201).json(mod);
};

exports.update = async (req, res) => {
  const mod = await load(req);
  res.json(await mod.update(pick(req.body, ['title', 'order'])));
};

exports.remove = async (req, res) => {
  const mod = await load(req);
  await mod.destroy();
  audit(req, 'delete', 'Module', mod.id, { title: mod.title });
  res.json({ message: 'O‘chirildi' });
};
