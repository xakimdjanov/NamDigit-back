const { Op } = require('sequelize');
const { Project, User, School, Program } = require('../models');
const { httpError } = require('../utils/http');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const bot = require('../bot/bot');
const pick = require('../utils/pick');

const FIELDS = ['title', 'summary', 'description', 'authors', 'technologies', 'githubUrl', 'demoUrl', 'images', 'programId'];
const INCLUDE = [
  { model: User, as: 'owner', attributes: ['id', 'fullName', 'grade'] },
  { model: School, attributes: ['id', 'number', 'name'] },
  { model: Program, attributes: ['id', 'name', 'slug', 'color'] },
];

// GET /projects/public?programId=&schoolId=&q= — tasdiqlangan loyihalar
exports.publicList = async (req, res) => {
  const where = { status: 'approved' };
  if (req.query.programId) where.programId = req.query.programId;
  if (req.query.schoolId) where.schoolId = req.query.schoolId;
  if (req.query.q) where.title = { [Op.iLike]: `%${req.query.q}%` };
  res.json(await Project.findAll({ where, include: INCLUDE, order: [['updatedAt', 'DESC']], limit: 200 }));
};

exports.publicOne = async (req, res) => {
  const p = await Project.findOne({ where: { id: req.params.id, status: 'approved' }, include: INCLUDE });
  if (!p) throw httpError(404, 'Loyiha topilmadi');
  res.json(p);
};

// O'quvchi loyihalari
exports.my = async (req, res) => res.json(await Project.findAll({ where: { ownerId: req.user.id }, include: INCLUDE, order: [['updatedAt', 'DESC']] }));

const own = async (req) => {
  const p = await Project.findOne({ where: { id: req.params.id, ownerId: req.user.id } });
  if (!p) throw httpError(404, 'Loyiha topilmadi');
  return p;
};

exports.getMine = async (req, res) => res.json(await own(req));

exports.create = async (req, res) => {
  const p = await Project.create({ ...pick(req.body, FIELDS), ownerId: req.user.id, schoolId: req.user.schoolId, status: 'draft' });
  res.status(201).json(p);
};

exports.update = async (req, res) => {
  const p = await own(req);
  if (p.status === 'pending') throw httpError(400, 'Loyiha ko‘rib chiqilmoqda, hozir tahrirlab bo‘lmaydi');
  // Tasdiqlangan loyiha o'zgarsa qayta ko'rib chiqiladi
  await p.update({ ...pick(req.body, FIELDS), ...(p.status === 'approved' && { status: 'draft' }) });
  res.json(p);
};

exports.remove = async (req, res) => {
  const p = await own(req);
  await p.destroy();
  res.json({ message: 'O‘chirildi' });
};

// POST /projects/:id/submit — public sahifa uchun tasdiqlashga yuborish
exports.submit = async (req, res) => {
  const p = await own(req);
  if (!p.title || !p.summary) throw httpError(400, 'Loyiha nomi va qisqacha tavsifini kiriting');
  await p.update({ status: 'pending', rejectReason: null });
  const admins = await User.findAll({ where: { role: 'superadmin' }, attributes: ['id'] });
  await notify(admins.map((a) => a.id), { type: 'project', title: 'Yangi loyiha tasdiqlashni kutmoqda', body: p.title, link: '/projects', telegram: false });
  bot.notifyModeration({
    title: 'Yangi loyiha moderatsiyada',
    user: req.user,
    phone: req.user.phone,
    extraText: `Loyiha: "${p.title}"`,
  });
  res.json(p);
};

// GET /projects?status= — admin (hammasi), koordinator (o'z maktabi)
exports.manageList = async (req, res) => {
  const where = { ...(req.query.status && { status: req.query.status }) };
  if (req.user.role === 'coordinator') where.schoolId = req.user.schoolId;
  else if (!req.query.status) where.status = { [Op.ne]: 'draft' };
  res.json(await Project.findAll({ where, include: INCLUDE, order: [['updatedAt', 'DESC']] }));
};

// PUT /projects/:id/moderate { status: approved|rejected, reason }
exports.moderate = async (req, res) => {
  const p = await Project.findByPk(req.params.id);
  if (!p) throw httpError(404, 'Loyiha topilmadi');
  if (!['approved', 'rejected'].includes(req.body.status)) throw httpError(400, 'Noto‘g‘ri holat');
  await p.update({ status: req.body.status, rejectReason: req.body.status === 'rejected' ? req.body.reason || null : null });
  audit(req, `project_${req.body.status}`, 'Project', p.id, { title: p.title });
  await notify(p.ownerId, {
    type: 'project',
    title: req.body.status === 'approved' ? 'Loyihangiz tasdiqlandi va public sahifada ko‘rinadi' : 'Loyihangiz rad etildi',
    body: [p.title, req.body.reason].filter(Boolean).join('\n'),
    link: '/cabinet/projects',
  });
  res.json(p);
};
