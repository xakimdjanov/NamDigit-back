const { ClubMeeting, Attendance, User, MonthlyReport, School } = require('../models');
const { httpError } = require('../utils/http');
const audit = require('../utils/audit');
const notify = require('../utils/notify');
const pick = require('../utils/pick');

// Koordinator — o'z maktabi; super admin — ?schoolId= orqali
const schoolOf = (req) => (req.user.role === 'coordinator' ? req.user.schoolId : Number(req.query.schoolId || req.body.schoolId));

const MEMBER_ATTRS = ['id', 'fullName', 'grade', 'clubMember', 'isLeader'];

// GET /club/meetings
exports.meetings = async (req, res) => {
  const schoolId = schoolOf(req);
  if (!schoolId) throw httpError(400, 'Maktab tanlanmagan');
  const meetings = await ClubMeeting.findAll({ where: { schoolId }, order: [['date', 'DESC']] });
  const counts = await Attendance.count({ where: { meetingId: meetings.map((m) => m.id), present: true }, group: ['meetingId'] });
  res.json(meetings.map((m) => ({ ...m.toJSON(), present: Number(counts.find((c) => c.meetingId === m.id)?.count || 0) })));
};

const loadMeeting = async (req) => {
  const m = await ClubMeeting.findByPk(req.params.id);
  if (!m || (req.user.role === 'coordinator' && m.schoolId !== req.user.schoolId)) throw httpError(404, 'Uchrashuv topilmadi');
  return m;
};

exports.createMeeting = async (req, res) => {
  const schoolId = schoolOf(req);
  const m = await ClubMeeting.create({ ...pick(req.body, ['title', 'date', 'location', 'notes']), schoolId });
  const members = await User.findAll({ where: { schoolId, role: 'student', clubMember: true, status: 'active' }, attributes: ['id'] });
  await notify(members.map((u) => u.id), { type: 'club', title: 'IT klub uchrashuvi', body: `${m.title} — ${new Date(m.date).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}${m.location ? `, ${m.location}` : ''}`, link: '/cabinet' });
  audit(req, 'create', 'ClubMeeting', m.id);
  res.status(201).json(m);
};

exports.updateMeeting = async (req, res) => {
  const m = await loadMeeting(req);
  res.json(await m.update(pick(req.body, ['title', 'date', 'location', 'notes'])));
};

exports.removeMeeting = async (req, res) => {
  const m = await loadMeeting(req);
  await m.destroy();
  res.json({ message: 'O‘chirildi' });
};

// GET /club/meetings/:id/attendance — klub a'zolari va davomat
exports.attendance = async (req, res) => {
  const m = await loadMeeting(req);
  const [students, marks] = await Promise.all([
    User.findAll({ where: { schoolId: m.schoolId, role: 'student', status: 'active' }, attributes: MEMBER_ATTRS, order: [['clubMember', 'DESC'], ['lastName', 'ASC']] }),
    Attendance.findAll({ where: { meetingId: m.id } }),
  ]);
  res.json({ meeting: m, students: students.map((s) => ({ ...s.toJSON(), present: marks.find((a) => a.userId === s.id)?.present ?? null })) });
};

// PUT /club/meetings/:id/attendance { marks: [{ userId, present }] }
exports.saveAttendance = async (req, res) => {
  const m = await loadMeeting(req);
  const marks = Array.isArray(req.body.marks) ? req.body.marks : [];
  const valid = new Set((await User.findAll({ where: { id: marks.map((x) => x.userId), schoolId: m.schoolId, role: 'student' }, attributes: ['id'] })).map((u) => u.id));
  const rows = marks.filter((x) => valid.has(Number(x.userId))).map((x) => ({ meetingId: m.id, userId: Number(x.userId), present: Boolean(x.present) }));
  await Attendance.bulkCreate(rows, { updateOnDuplicate: ['present', 'updatedAt'] });
  audit(req, 'attendance', 'ClubMeeting', m.id, { marked: rows.length });
  res.json({ saved: rows.length });
};

// GET /club/reports — oylik hisobotlar (koordinator: o'ziniki, admin: hammasi)
exports.reports = async (req, res) => {
  const where = req.user.role === 'coordinator' ? { schoolId: req.user.schoolId } : (req.query.schoolId ? { schoolId: req.query.schoolId } : {});
  res.json(await MonthlyReport.findAll({
    where, order: [['month', 'DESC']],
    include: [{ model: School, attributes: ['id', 'number', 'name'] }, { model: User, as: 'submittedBy', attributes: ['id', 'fullName'] }],
  }));
};

// POST /club/reports { month, summary } — statistikasi avtomatik qo'shiladi
exports.submitReport = async (req, res) => {
  const { month, summary } = req.body;
  if (!/^\d{4}-\d{2}$/.test(month || '')) throw httpError(400, 'Oyni tanlang');
  if (!String(summary || '').trim()) throw httpError(400, 'Hisobot matnini yozing');
  const schoolId = req.user.schoolId;
  const from = new Date(`${month}-01T00:00:00`);
  const to = new Date(from); to.setMonth(to.getMonth() + 1);
  const { Op } = require('sequelize');
  const [students, clubMembers, newStudents, meetings] = await Promise.all([
    User.count({ where: { schoolId, role: 'student', status: 'active' } }),
    User.count({ where: { schoolId, role: 'student', clubMember: true } }),
    User.count({ where: { schoolId, role: 'student', createdAt: { [Op.gte]: from, [Op.lt]: to } } }),
    ClubMeeting.findAll({ where: { schoolId, date: { [Op.gte]: from, [Op.lt]: to } }, attributes: ['id'] }),
  ]);
  const present = await Attendance.count({ where: { meetingId: meetings.map((x) => x.id), present: true } });
  const stats = { students, clubMembers, newStudents, meetings: meetings.length, attendance: present };
  const [report] = await MonthlyReport.upsert({ schoolId, month, summary: summary.trim(), stats, submittedById: req.user.id });
  audit(req, 'monthly_report', 'School', schoolId, { month });
  const admins = await User.findAll({ where: { role: 'superadmin' }, attributes: ['id'] });
  await notify(admins.map((a) => a.id), { type: 'report', title: 'Yangi oylik hisobot', body: month, link: '/monthly-reports', telegram: false });
  res.status(201).json(report);
};

exports.removeReport = async (req, res) => {
  const r = await MonthlyReport.findByPk(req.params.id);
  if (!r) throw httpError(404, 'Hisobot topilmadi');
  if (req.user.role === 'coordinator' && r.schoolId !== req.user.schoolId) throw httpError(403, 'Ruxsat yo‘q');
  await r.destroy();
  audit(req, 'delete', 'MonthlyReport', r.id);
  res.json({ message: 'O‘chirildi' });
};
