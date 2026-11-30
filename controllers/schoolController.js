const { Op } = require('sequelize');
const { School, User, Project, Enrollment, Submission, ClubMeeting, MonthlyReport, Event } = require('../models');
const { httpError } = require('../utils/http');
const audit = require('../utils/audit');
const pick = require('../utils/pick');

const FIELDS = ['number', 'name', 'address', 'phone', 'status', 'clubStatus'];

// Maktablar bo'yicha sonlar: { schoolId: { student, coordinator, club, projects } }
const countsBySchool = async () => {
  const [byRole, club, projects] = await Promise.all([
    User.count({ where: { schoolId: { [Op.ne]: null }, status: 'active' }, group: ['schoolId', 'role'] }),
    User.count({ where: { clubMember: true, status: 'active' }, group: ['schoolId'] }),
    Project.count({ where: { status: 'approved' }, group: ['schoolId'] }),
  ]);
  const map = {};
  const at = (id) => (map[id] ||= { students: 0, coordinators: 0, clubMembers: 0, projects: 0 });
  byRole.forEach((r) => { if (r.role === 'student') at(r.schoolId).students = Number(r.count); if (r.role === 'coordinator') at(r.schoolId).coordinators = Number(r.count); });
  club.forEach((r) => { at(r.schoolId).clubMembers = Number(r.count); });
  projects.forEach((r) => { if (r.schoolId) at(r.schoolId).projects = Number(r.count); });
  return map;
};

const COORD = { model: User, attributes: ['id', 'fullName', 'position'], where: { role: 'coordinator', status: 'active' }, required: false };

// GET /schools/public?q=&club= — ochiq ro'yxat (qidiruv, filtr)
exports.publicList = async (req, res) => {
  const where = { status: 'active' };
  if (req.query.club) where.clubStatus = req.query.club;
  if (req.query.q) {
    const n = parseInt(req.query.q, 10);
    where[Op.or] = [{ name: { [Op.iLike]: `%${req.query.q}%` } }, { address: { [Op.iLike]: `%${req.query.q}%` } }, ...(n ? [{ number: n }] : [])];
  }
  const [schools, counts] = await Promise.all([
    School.findAll({ where, include: COORD, order: [['number', 'ASC']] }),
    countsBySchool(),
  ]);
  res.json(schools.map((s) => ({
    id: s.id, number: s.number, name: s.name, address: s.address, clubStatus: s.clubStatus,
    coordinators: s.Users.map((u) => ({ id: u.id, fullName: u.fullName, position: u.position })),
    ...(counts[s.id] || { students: 0, coordinators: 0, clubMembers: 0, projects: 0 }),
  })));
};

// Maktab statistikasi
const schoolStats = async (id) => {
  const studentWhere = { schoolId: id, role: 'student', status: 'active' };
  const [students, clubMembers, leaders, enrollments, submissions, accepted, projects, meetings] = await Promise.all([
    User.count({ where: studentWhere }),
    User.count({ where: { ...studentWhere, clubMember: true } }),
    User.count({ where: { ...studentWhere, isLeader: true } }),
    Enrollment.count({ where: { status: 'approved' }, include: { model: User, where: studentWhere, attributes: [] } }),
    Submission.count({ include: { model: User, where: studentWhere, attributes: [] } }),
    Submission.count({ where: { status: 'accepted' }, include: { model: User, where: studentWhere, attributes: [] } }),
    Project.count({ where: { schoolId: id, status: 'approved' } }),
    ClubMeeting.count({ where: { schoolId: id } }),
  ]);
  return { students, clubMembers, leaders, enrollments, submissions, accepted, projects, meetings };
};

// GET /schools/public/:id — maktab sahifasi
exports.publicOne = async (req, res) => {
  const school = await School.findOne({ where: { id: req.params.id, status: 'active' }, include: COORD });
  if (!school) throw httpError(404, 'Maktab topilmadi');
  const projects = await Project.findAll({ where: { schoolId: school.id, status: 'approved' }, order: [['createdAt', 'DESC']], limit: 12 });
  res.json({ ...school.toJSON(), coordinators: school.Users, stats: await schoolStats(school.id), projects });
};

// GET /schools/:id/statistics
exports.statistics = async (req, res) => {
  const id = req.user.role === 'coordinator' ? req.user.schoolId : req.params.id;
  res.json(await schoolStats(id));
};

// GET /schools — admin: barcha maktablar sonlar bilan
exports.list = async (req, res) => {
  const where = {};
  if (req.query.status) where.status = req.query.status;
  if (req.query.club) where.clubStatus = req.query.club;
  if (req.query.q) where.name = { [Op.iLike]: `%${req.query.q}%` };
  const [schools, counts] = await Promise.all([School.findAll({ where, include: COORD, order: [['number', 'ASC']] }), countsBySchool()]);
  res.json(schools.map((s) => ({ ...s.toJSON(), ...(counts[s.id] || { students: 0, coordinators: 0, clubMembers: 0, projects: 0 }) })));
};

exports.create = async (req, res) => {
  const school = await School.create({ status: 'active', ...pick(req.body, FIELDS) });
  audit(req, 'create', 'School', school.id, { number: school.number });
  res.status(201).json(school);
};

exports.update = async (req, res) => {
  const school = await School.findByPk(req.params.id);
  if (!school) throw httpError(404, 'Maktab topilmadi');
  await school.update(pick(req.body, FIELDS));
  audit(req, 'update', 'School', school.id, pick(req.body, ['status', 'clubStatus']));
  res.json(school);
};

exports.remove = async (req, res) => {
  const school = await School.findByPk(req.params.id);
  if (!school) throw httpError(404, 'Maktab topilmadi');
  const id = school.id;

  // Maktabga bog'liq foydalanuvchilar va ma'lumotlarni tozalash (user bor-yo'qligidan qat'i nazar o'chirish)
  await Promise.all([
    User.update({ schoolId: null }, { where: { schoolId: id } }).catch(() => {}),
    Project.update({ schoolId: null }, { where: { schoolId: id } }).catch(() => {}),
    Event.update({ schoolId: null }, { where: { schoolId: id } }).catch(() => {}),
    ClubMeeting.destroy({ where: { schoolId: id } }).catch(() => {}),
    MonthlyReport.destroy({ where: { schoolId: id } }).catch(() => {}),
  ]);

  await school.destroy();
  audit(req, 'delete', 'School', id, { number: school.number });
  res.json({ message: 'O‘chirildi' });
};

// POST /schools/import { rows: [{ number, name, address, phone }] } — Excel/CSV dan ommaviy import
exports.import = async (req, res) => {
  const rows = Array.isArray(req.body.rows) ? req.body.rows : [];
  if (!rows.length) throw httpError(400, 'Fayl bo‘sh');
  if (rows.length > 2000) throw httpError(400, 'Bir martada 2000 tadan ko‘p qator bo‘lmasin');
  let created = 0; let updated = 0; const errors = [];
  for (const [i, r] of rows.entries()) {
    const number = parseInt(r.number, 10);
    const name = String(r.name || '').trim();
    if (!number || number < 1) { errors.push(`${i + 2}-qator: maktab raqami noto‘g‘ri`); continue; }
    const data = { name: name || `${number}-maktab`, address: String(r.address || '').trim() || null, phone: String(r.phone || '').trim() || null };
    const existing = await School.findOne({ where: { number } });
    if (existing) { await existing.update(data); updated += 1; } else { await School.create({ number, ...data, status: 'active' }); created += 1; }
  }
  audit(req, 'import', 'School', null, { created, updated, errors: errors.length });
  res.json({ created, updated, errors });
};

// PUT /schools/:id/coordinator { userId } — maktabga koordinator biriktirish
exports.assignCoordinator = async (req, res) => {
  const school = await School.findByPk(req.params.id);
  const user = await User.findByPk(req.body.userId);
  if (!school || !user) throw httpError(404, 'Maktab yoki foydalanuvchi topilmadi');
  if (user.role === 'superadmin') throw httpError(400, 'Super adminni koordinator qilib bo‘lmaydi');
  await user.update({ role: 'coordinator', schoolId: school.id, status: 'active', isVerified: true });
  audit(req, 'assign_coordinator', 'School', school.id, { userId: user.id });
  res.json(user);
};

// GET/PUT /schools/mine — koordinator o'z maktabi
exports.mine = async (req, res) => {
  const school = await School.findByPk(req.user.schoolId, { include: COORD });
  if (!school) throw httpError(404, 'Maktab topilmadi');
  res.json({ ...school.toJSON(), stats: await schoolStats(school.id) });
};

exports.updateMine = async (req, res) => {
  const school = await School.findByPk(req.user.schoolId);
  if (!school) throw httpError(404, 'Maktab topilmadi');
  await school.update(pick(req.body, ['name', 'address', 'phone', 'clubStatus']));
  audit(req, 'update', 'School', school.id);
  res.json(school);
};
