const { Enrollment, Course, User, School, Program } = require('../models');
const { httpError } = require('../utils/http');
const access = require('../utils/access');
const notify = require('../utils/notify');
const audit = require('../utils/audit');

// GET /enrollments/my — o'quvchi kurslari va progress
exports.my = async (req, res) => {
  const rows = await Enrollment.findAll({
    where: { userId: req.user.id },
    include: { model: Course, include: { model: Program, attributes: ['id', 'name', 'color', 'icon'] } },
    order: [['updatedAt', 'DESC']],
  });
  const progress = await access.courseProgress(req.user.id, rows.filter((r) => r.status === 'approved').map((r) => r.courseId));
  res.json(rows.map((r) => ({ ...r.toJSON(), progress: progress[r.courseId] || null })));
};

const scopeWhere = async (user) => {
  if (user.role === 'mentor') return { enrollment: { courseId: await access.mentorCourseIds(user.id) }, user: {} };
  if (user.role === 'coordinator') return { enrollment: {}, user: { schoolId: user.schoolId } };
  return { enrollment: {}, user: {} };
};

// GET /enrollments?status=&courseId=
exports.list = async (req, res) => {
  const s = await scopeWhere(req.user);
  const where = { ...s.enrollment, ...(req.query.status && { status: req.query.status }) };
  if (req.query.courseId) where.courseId = s.enrollment.courseId ? s.enrollment.courseId.filter((id) => id === Number(req.query.courseId)) : req.query.courseId;
  res.json(await Enrollment.findAll({
    where,
    include: [
      { model: User, attributes: ['id', 'fullName', 'grade', 'schoolId', 'level'], where: s.user, include: { model: School, attributes: ['id', 'number', 'name'] } },
      { model: Course, attributes: ['id', 'title', 'status'] },
    ],
    order: [['createdAt', 'DESC']],
    limit: 500,
  }));
};

// PUT /enrollments/:id { status: approved|rejected }
exports.decide = async (req, res) => {
  const e = await Enrollment.findByPk(req.params.id, { include: [User, Course] });
  if (!e) throw httpError(404, 'Ariza topilmadi');
  const u = req.user;
  const allowed = u.role === 'superadmin'
    || (u.role === 'coordinator' && e.User.schoolId === u.schoolId)
    || (u.role === 'mentor' && (await access.canManageCourse(u, e.courseId)));
  if (!allowed) throw httpError(403, 'Ruxsat yo‘q');
  if (!['approved', 'rejected'].includes(req.body.status)) throw httpError(400, 'Noto‘g‘ri holat');

  await e.update({ status: req.body.status, decidedAt: new Date() });
  audit(req, `enrollment_${req.body.status}`, 'Enrollment', e.id, { course: e.Course.title, student: e.userId });
  await notify(e.userId, {
    type: 'enrollment',
    title: req.body.status === 'approved' ? 'Kursga qabul qilindingiz' : 'Kursga arizangiz rad etildi',
    body: e.Course.title,
    link: `/cabinet/courses/${e.courseId}`,
  });
  res.json(e);
};

// DELETE /enrollments/:id — arizani o'chirish (admin, koordinator yoki o'quvchi)
exports.remove = async (req, res) => {
  const e = await Enrollment.findByPk(req.params.id, { include: [User] });
  if (!e) throw httpError(404, 'Ariza topilmadi');
  const u = req.user;
  const allowed = u.role === 'superadmin'
    || (u.role === 'coordinator' && e.User?.schoolId === u.schoolId)
    || (u.role === 'mentor' && (await access.canManageCourse(u, e.courseId)))
    || (e.userId === u.id);
  if (!allowed) throw httpError(403, 'Ruxsat yo‘q');
  await e.destroy();
  audit(req, 'delete', 'Enrollment', e.id);
  res.json({ message: 'O‘chirildi' });
};

// DELETE /enrollments/:id/cancel — o'quvchi kutilayotgan arizasini bekor qiladi
exports.cancel = async (req, res) => {
  const e = await Enrollment.findOne({ where: { id: req.params.id, userId: req.user.id } });
  if (!e) throw httpError(404, 'Ariza topilmadi');
  await e.destroy();
  res.json({ message: 'Bekor qilindi' });
};
