const crypto = require('crypto');
const { Op } = require('sequelize');
const {
  User, School, Program, LoginHistory, Enrollment, Submission, Project, AuditLog,
  CourseMentor, LessonProgress, EventRegistration, Attendance, Message, Notification,
  Otp, TelegramSession, RefreshToken, MonthlyReport, Event,
} = require('../models');
const { httpError, normEmail, normPhone } = require('../utils/http');
const { pageParams, pageResult, sortParam } = require('../utils/paginate');
const { revokeAll } = require('../utils/token');
const mail = require('../utils/mail');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const { notify: tgNotify } = require('../bot/bot');
const pick = require('../utils/pick');

const FIELDS = ['firstName', 'lastName', 'email', 'phone', 'role', 'schoolId', 'grade', 'birthDate', 'level', 'programId',
  'position', 'specialty', 'experience', 'bio', 'avatar', 'status', 'password', 'clubMember', 'isLeader', 'parentName', 'parentPhone'];

// Koordinator faqat o'z maktabi o'quvchilarini ko'radi (data isolation)
const scope = (req) => (req.user.role === 'coordinator' ? { schoolId: req.user.schoolId, role: 'student' } : {});

const clean = (body) => {
  const data = pick(body, FIELDS);
  if (data.email) data.email = normEmail(data.email);
  if (data.phone) data.phone = normPhone(data.phone);
  if (!data.password) delete data.password;
  return data;
};

const INCLUDE = [{ model: School, attributes: ['id', 'number', 'name'] }, { model: Program, as: 'program', attributes: ['id', 'name'] }];

// GET /users?role=&status=&schoolId=&q=&club=&page=&limit=&sort=&order=
exports.list = async (req, res) => {
  const { role, status, schoolId, q, club } = req.query;
  const where = { ...(role && { role }), ...(status && { status }), ...(schoolId && { schoolId }), ...scope(req) };
  if (club === 'member') where.clubMember = true;
  if (club === 'leader') where.isLeader = true;
  if (q) {
    const like = { [Op.iLike]: `%${q}%` };
    where[Op.or] = [{ firstName: like }, { lastName: like }, { email: like }, { phone: like }];
  }
  const p = pageParams(req, 25);
  const result = await User.findAndCountAll({
    where, include: INCLUDE, limit: p.limit, offset: p.offset, distinct: true,
    order: sortParam(req, ['createdAt', 'lastName', 'lastLoginAt', 'grade']),
  });
  res.json(pageResult(result, p));
};

// GET /users/applications — moderatsiyadagi koordinatorlar
exports.applications = async (req, res) =>
  res.json(await User.findAll({ where: { role: 'coordinator', status: 'pending', isVerified: true }, include: School, order: [['createdAt', 'ASC']] }));

// GET /users/:id — profil + faollik
exports.getOne = async (req, res) => {
  const user = await User.findOne({ where: { id: req.params.id, ...scope(req) }, include: INCLUDE });
  if (!user) throw httpError(404, 'Foydalanuvchi topilmadi');
  const [enrollments, submissions, accepted, projects, logins] = await Promise.all([
    Enrollment.count({ where: { userId: user.id, status: 'approved' } }),
    Submission.count({ where: { userId: user.id } }),
    Submission.count({ where: { userId: user.id, status: 'accepted' } }),
    Project.count({ where: { ownerId: user.id } }),
    LoginHistory.findAll({ where: { userId: user.id }, order: [['createdAt', 'DESC']], limit: 10 }),
  ]);
  res.json({ ...user.toJSON(), stats: { enrollments, submissions, accepted, projects }, logins });
};

// POST /users — admin tomonidan yaratilgan hisob darhol faol (mentor, koordinator, o'quvchi)
exports.create = async (req, res) => {
  const data = clean(req.body);
  if (!data.password || data.password.length < 8) throw httpError(400, 'Parol kamida 8 ta belgidan iborat bo‘lsin');
  const user = await User.create({ status: 'active', ...data, isVerified: true, emailVerified: Boolean(data.email), phoneVerified: false });
  audit(req, 'create', 'User', user.id, { role: user.role, name: user.fullName });
  res.status(201).json(user);
};

exports.update = async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw httpError(404, 'Foydalanuvchi topilmadi');
  const data = clean(req.body);
  if (user.id === req.user.id) { delete data.role; delete data.status; }
  if (data.password && data.password.length < 8) throw httpError(400, 'Parol kamida 8 ta belgidan iborat bo‘lsin');
  if (data.phone && data.phone !== user.phone) data.phoneVerified = false;
  const before = { role: user.role, status: user.status };
  await user.update(data);
  if (data.password || (data.status && data.status !== 'active')) await revokeAll(user.id);
  audit(req, 'update', 'User', user.id, { before, after: { role: user.role, status: user.status }, passwordChanged: Boolean(data.password) });
  res.json(await User.findByPk(user.id, { include: INCLUDE }));
};

exports.remove = async (req, res) => {
  if (Number(req.params.id) === req.user.id) throw httpError(400, 'O‘zingizni o‘chira olmaysiz');
  const user = await User.findByPk(req.params.id);
  if (!user) throw httpError(404, 'Foydalanuvchi topilmadi');
  const id = user.id;

  const {
    CourseMentor, Enrollment, Submission, LessonProgress,
    EventRegistration, Attendance, Message, Notification,
    LoginHistory, Otp, TelegramSession, RefreshToken,
    Project, MonthlyReport, Event, AuditLog
  } = require('../models');

  // Bog'liq barcha ma'lumotlarni tozalab, foydalanuvchini muammosiz o'chirish
  await Promise.all([
    CourseMentor.destroy({ where: { userId: id } }).catch(() => {}),
    Enrollment.destroy({ where: { userId: id } }).catch(() => {}),
    Submission.destroy({ where: { userId: id } }).catch(() => {}),
    Submission.update({ reviewerId: null }, { where: { reviewerId: id } }).catch(() => {}),
    LessonProgress.destroy({ where: { userId: id } }).catch(() => {}),
    EventRegistration.destroy({ where: { userId: id } }).catch(() => {}),
    Attendance.destroy({ where: { userId: id } }).catch(() => {}),
    Message.destroy({ where: { [Op.or]: [{ studentId: id }, { senderId: id }] } }).catch(() => {}),
    Notification.destroy({ where: { userId: id } }).catch(() => {}),
    LoginHistory.destroy({ where: { userId: id } }).catch(() => {}),
    Otp.destroy({ where: { userId: id } }).catch(() => {}),
    TelegramSession.destroy({ where: { userId: id } }).catch(() => {}),
    RefreshToken.destroy({ where: { userId: id } }).catch(() => {}),
    Project.destroy({ where: { ownerId: id } }).catch(() => {}),
    MonthlyReport.update({ submittedById: null }, { where: { submittedById: id } }).catch(() => {}),
    Event.update({ createdById: null }, { where: { createdById: id } }).catch(() => {}),
    AuditLog.update({ userId: null }, { where: { userId: id } }).catch(() => {}),
  ]);

  await user.destroy();
  audit(req, 'delete', 'User', id, { name: user.fullName, role: user.role });
  res.json({ message: 'O‘chirildi' });
};

// PUT /users/:id/password — admin vaqtinchalik parol o'rnatadi
exports.resetPassword = async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw httpError(404, 'Foydalanuvchi topilmadi');
  const password = req.body.password || `Em${crypto.randomInt(10000000, 99999999)}`;
  if (password.length < 8) throw httpError(400, 'Parol kamida 8 ta belgidan iborat bo‘lsin');
  await user.update({ password, failedLogins: 0, lockedUntil: null });
  await revokeAll(user.id);
  audit(req, 'password_reset', 'User', user.id);
  res.json({ message: 'Parol yangilandi', password });
};

// Koordinator arizasini tasdiqlash / rad etish (super admin)
const findApplicant = async (id) => {
  const user = await User.findOne({ where: { id, role: 'coordinator' }, include: School });
  if (!user) throw httpError(404, 'Ariza topilmadi');
  return user;
};

exports.approve = async (req, res) => {
  const user = await findApplicant(req.params.id);
  await user.update({ status: 'active', rejectReason: null });
  if (user.School && user.School.status !== 'active') await user.School.update({ status: 'active' });
  if (user.email) mail.sendApproved(user).catch(() => {});
  tgNotify(user.telegramId, `🎉 Arizangiz tasdiqlandi!\n\n${user.School?.number}-maktab koordinatori sifatida boshqaruv paneliga kirishingiz mumkin:\n${process.env.ADMIN_URL}`);
  audit(req, 'approve', 'Coordinator', user.id, { school: user.School?.number });
  res.json(user);
};

exports.reject = async (req, res) => {
  const user = await findApplicant(req.params.id);
  const reason = String(req.body.reason || '').trim() || null;
  await user.update({ status: 'rejected', rejectReason: reason });
  if (user.School?.status === 'pending') {
    const active = await User.count({ where: { schoolId: user.schoolId, role: 'coordinator', status: 'active' } });
    if (!active) await user.School.update({ status: 'rejected' });
  }
  if (user.email) mail.sendRejected(user, reason).catch(() => {});
  tgNotify(user.telegramId, `❌ Arizangiz rad etildi.${reason ? `\n\nSabab: ${reason}` : ''}\n\nMa’lumotlarni to‘g‘rilab qayta ariza yuborishingiz mumkin.`);
  audit(req, 'reject', 'Coordinator', user.id, { reason });
  res.json(user);
};

// PUT /users/:id/student-status { status: active|rejected|blocked } — o'quvchini tasdiqlash (koordinator/admin)
exports.studentStatus = async (req, res) => {
  const student = await User.findOne({ where: { id: req.params.id, role: 'student', ...scope(req) } });
  if (!student) throw httpError(404, 'O‘quvchi topilmadi');
  const { status } = req.body;
  if (!['active', 'rejected', 'blocked'].includes(status)) throw httpError(400, 'Noto‘g‘ri holat');
  await student.update({ status, rejectReason: req.body.reason || null });
  if (status !== 'active') await revokeAll(student.id);
  if (status === 'active') await notify(student.id, { type: 'account', title: 'Hisobingiz tasdiqlandi', body: 'Endi platformadan to‘liq foydalanishingiz mumkin', link: '/cabinet' });
  audit(req, `student_${status}`, 'User', student.id);
  res.json(student);
};

// PUT /users/:id/club { clubMember, isLeader } — IT klub a'zoligi (koordinator)
exports.club = async (req, res) => {
  const student = await User.findOne({ where: { id: req.params.id, role: 'student', ...scope(req) } });
  if (!student) throw httpError(404, 'O‘quvchi topilmadi');
  const data = pick(req.body, ['clubMember', 'isLeader']);
  if (data.isLeader) data.clubMember = true;
  if (data.clubMember === false) data.isLeader = false;
  await student.update(data);
  audit(req, 'club_update', 'User', student.id, data);
  res.json(student);
};

// GET /users/history?userId= — kirish tarixi
exports.history = async (req, res) => {
  const p = pageParams(req, 50);
  const where = req.query.userId ? { userId: req.query.userId } : {};
  const result = await LoginHistory.findAndCountAll({
    where,
    include: { model: User, attributes: ['id', 'fullName', 'email', 'phone', 'role', 'schoolId'], where: scope(req) },
    order: [['createdAt', 'DESC']], limit: p.limit, offset: p.offset,
  });
  res.json(pageResult(result, p));
};

// GET /users/:id/activity — foydalanuvchi amallari (audit)
exports.activity = async (req, res) =>
  res.json(await AuditLog.findAll({ where: { [Op.or]: [{ userId: req.params.id }, { entity: 'User', entityId: String(req.params.id) }] }, order: [['createdAt', 'DESC']], limit: 50 }));
