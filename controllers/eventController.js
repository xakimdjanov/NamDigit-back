const { Op } = require('sequelize');
const { Event, EventRegistration, User, School } = require('../models');
const { httpError } = require('../utils/http');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const pick = require('../utils/pick');

const FIELDS = ['title', 'description', 'type', 'startsAt', 'endsAt', 'location', 'image', 'capacity', 'status', 'results'];
const SCHOOL = { model: School, attributes: ['id', 'number', 'name'] };

const withCounts = async (events, user) => {
  const ids = events.map((e) => e.id);
  const counts = await EventRegistration.count({ where: { eventId: ids }, group: ['eventId'] });
  const mine = user ? new Set((await EventRegistration.findAll({ where: { eventId: ids, userId: user.id } })).map((r) => r.eventId)) : new Set();
  return events.map((e) => ({ ...e.toJSON(), participants: Number(counts.find((c) => c.eventId === e.id)?.count || 0), registered: mine.has(e.id) }));
};

// GET /events?when=upcoming|past — ochiq ro'yxat
exports.publicList = async (req, res) => {
  const where = { status: { [Op.in]: ['upcoming', 'finished'] } };
  if (req.query.when === 'upcoming') Object.assign(where, { status: 'upcoming', startsAt: { [Op.gte]: new Date(Date.now() - 864e5) } });
  if (req.query.when === 'past') where.status = 'finished';
  const events = await Event.findAll({ where, include: SCHOOL, order: [['startsAt', req.query.when === 'past' ? 'DESC' : 'ASC']], limit: Number(req.query.limit) || 100 });
  res.json(await withCounts(events, req.user));
};

exports.publicOne = async (req, res) => {
  const e = await Event.findOne({ where: { id: req.params.id, status: { [Op.ne]: 'pending' } }, include: SCHOOL });
  if (!e) throw httpError(404, 'Tadbir topilmadi');
  res.json((await withCounts([e], req.user))[0]);
};

// POST/DELETE /events/:id/register — o'quvchi ro'yxatdan o'tadi
exports.register = async (req, res) => {
  const e = await Event.findByPk(req.params.id);
  if (!e || e.status !== 'upcoming') throw httpError(400, 'Bu tadbirga ro‘yxatdan o‘tib bo‘lmaydi');
  if (req.method === 'DELETE') {
    await EventRegistration.destroy({ where: { eventId: e.id, userId: req.user.id } });
    return res.json({ registered: false });
  }
  if (e.capacity && (await EventRegistration.count({ where: { eventId: e.id } })) >= e.capacity) throw httpError(400, 'Joylar to‘lgan');
  await EventRegistration.findOrCreate({ where: { eventId: e.id, userId: req.user.id } });
  res.json({ registered: true });
};

// GET /events/manage — admin: hammasi; koordinator: o'z maktabi takliflari
exports.manageList = async (req, res) => {
  const where = req.user.role === 'coordinator' ? { schoolId: req.user.schoolId } : {};
  if (req.query.status) where.status = req.query.status;
  const events = await Event.findAll({ where, include: [SCHOOL, { model: User, as: 'createdBy', attributes: ['id', 'fullName'] }], order: [['startsAt', 'DESC']] });
  res.json(await withCounts(events));
};

// GET /events/:id/participants
exports.participants = async (req, res) =>
  res.json(await EventRegistration.findAll({
    where: { eventId: req.params.id },
    include: { model: User, attributes: ['id', 'fullName', 'grade', 'phone'], include: { model: School, attributes: ['number', 'name'] } },
    order: [['createdAt', 'ASC']],
  }));

const announce = async (e) => {
  const students = await User.findAll({ where: { role: 'student', status: 'active' }, attributes: ['id'] });
  await notify(students.map((s) => s.id), {
    type: 'event', title: 'Yangi tadbir e’lon qilindi', body: `${e.title} — ${new Date(e.startsAt).toLocaleDateString('uz-UZ')}`, link: `/events/${e.id}`, telegram: false,
  });
};

exports.create = async (req, res) => {
  const e = await Event.create({ ...pick(req.body, FIELDS), createdById: req.user.id });
  audit(req, 'create', 'Event', e.id, { title: e.title });
  if (e.status === 'upcoming') await announce(e);
  res.status(201).json(e);
};

// POST /events/propose — koordinator maktab tadbirini e'lon qilish uchun ariza yuboradi
exports.propose = async (req, res) => {
  const e = await Event.create({ ...pick(req.body, ['title', 'description', 'type', 'startsAt', 'endsAt', 'location', 'image', 'capacity']), status: 'pending', schoolId: req.user.schoolId, createdById: req.user.id });
  const admins = await User.findAll({ where: { role: 'superadmin' }, attributes: ['id'] });
  await notify(admins.map((a) => a.id), { type: 'event', title: 'Tadbir e’lon qilish uchun ariza', body: e.title, link: '/events', telegram: false });
  res.status(201).json(e);
};

exports.update = async (req, res) => {
  const e = await Event.findByPk(req.params.id);
  if (!e) throw httpError(404, 'Tadbir topilmadi');
  const wasPending = e.status === 'pending';
  await e.update(pick(req.body, FIELDS));
  audit(req, 'update', 'Event', e.id, { status: e.status });
  if (wasPending && e.status === 'upcoming') {
    await announce(e);
    if (e.createdById) await notify(e.createdById, { type: 'event', title: 'Tadbir arizangiz tasdiqlandi', body: e.title, link: '/events' });
  }
  if (e.status === 'finished' && e.results) {
    const regs = await EventRegistration.findAll({ where: { eventId: e.id }, attributes: ['userId'] });
    await notify(regs.map((r) => r.userId), { type: 'results', title: 'Tadbir natijalari e’lon qilindi', body: e.title, link: `/events/${e.id}`, telegram: false });
  }
  res.json(e);
};

exports.remove = async (req, res) => {
  const e = await Event.findByPk(req.params.id);
  if (!e) throw httpError(404, 'Tadbir topilmadi');
  await e.destroy();
  audit(req, 'delete', 'Event', e.id, { title: e.title });
  res.json({ message: 'O‘chirildi' });
};
