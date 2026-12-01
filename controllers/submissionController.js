const { Op } = require('sequelize');
const { Submission, Assignment, Course, Lesson, User, School } = require('../models');
const { httpError } = require('../utils/http');
const { pageParams, pageResult } = require('../utils/paginate');
const access = require('../utils/access');
const notify = require('../utils/notify');
const audit = require('../utils/audit');

const REVIEWER = { model: User, as: 'reviewer', attributes: ['id', 'fullName'] };
const STATUS_TEXT = { under_review: 'tekshirilmoqda', revision_required: 'qayta ishlashga qaytarildi', accepted: 'qabul qilindi' };

const assertCanAccess = async (u, sub) => {
  const allowed = u.role === 'superadmin'
    || (u.role === 'coordinator' && sub.User?.schoolId === u.schoolId)
    || (u.role === 'mentor' && (await access.canManageCourse(u, sub.Assignment?.courseId)));
  if (!allowed) throw httpError(403, 'Ruxsat yo‘q');
};

// GET /submissions/my
exports.my = async (req, res) =>
  res.json(await Submission.findAll({
    where: { userId: req.user.id },
    include: [{ model: Assignment, attributes: ['id', 'title', 'type', 'maxScore', 'courseId'], include: { model: Course, attributes: ['id', 'title'] } }, REVIEWER],
    order: [['updatedAt', 'DESC']],
  }));

// Xodim qaysi javoblarni ko'radi: admin — hammasi, mentor — o'z kurslari, koordinator — o'z maktabi
const scopeFor = async (user) => {
  if (user.role === 'mentor') return { assignmentWhere: { courseId: await access.mentorCourseIds(user.id) } };
  if (user.role === 'coordinator') return { userWhere: { schoolId: user.schoolId } };
  return {};
};

// GET /submissions?status=&courseId=&assignmentId=&q=&page=
exports.list = async (req, res) => {
  const { status, courseId, assignmentId, q } = req.query;
  const { assignmentWhere = {}, userWhere = {} } = await scopeFor(req.user);
  if (courseId) assignmentWhere.courseId = req.user.role === 'mentor' ? (assignmentWhere.courseId.includes(Number(courseId)) ? courseId : -1) : courseId;
  if (q) userWhere[Op.or] = [{ firstName: { [Op.iLike]: `%${q}%` } }, { lastName: { [Op.iLike]: `%${q}%` } }];
  const p = pageParams(req, 25);
  const result = await Submission.findAndCountAll({
    where: { ...(status && { status: status.split(',') }), ...(assignmentId && { assignmentId }) },
    include: [
      { model: User, attributes: ['id', 'fullName', 'grade', 'schoolId'], where: userWhere, include: { model: School, attributes: ['id', 'number', 'name'] } },
      { model: Assignment, where: assignmentWhere, attributes: ['id', 'title', 'type', 'maxScore', 'answer', 'questions', 'criteria', 'deadline', 'courseId'], include: { model: Course, attributes: ['id', 'title'] } },
      REVIEWER,
    ],
    order: [['updatedAt', 'DESC']], limit: p.limit, offset: p.offset, distinct: true,
  });
  res.json(pageResult(result, p));
};

// GET /submissions/:id — topshiriq va yuborilgan javobning to'liq tafsilotlari
exports.getOne = async (req, res) => {
  const sub = await Submission.findByPk(req.params.id, {
    include: [
      {
        model: User,
        attributes: ['id', 'fullName', 'firstName', 'lastName', 'email', 'phone', 'grade', 'level', 'schoolId'],
        include: { model: School, attributes: ['id', 'number', 'name', 'address'] },
      },
      {
        model: Assignment,
        include: [
          { model: Course, attributes: ['id', 'title'] },
          { model: Lesson, attributes: ['id', 'title'] },
        ],
      },
      { model: User, as: 'reviewer', attributes: ['id', 'fullName', 'role'] },
    ],
  });
  if (!sub) throw httpError(404, 'Javob topilmadi');
  await assertCanAccess(req.user, sub);
  res.json(sub);
};

// PUT /submissions/:id/review { action: start|revision|accept, score, feedback }
exports.review = async (req, res) => {
  const sub = await Submission.findByPk(req.params.id, { include: [User, Assignment] });
  if (!sub) throw httpError(404, 'Javob topilmadi');
  const u = req.user;
  await assertCanAccess(u, sub);

  const { action } = req.body;
  const feedback = String(req.body.feedback || '').trim() || null;
  let data;
  if (action === 'start') data = { status: 'under_review' };
  else if (action === 'revision') {
    if (!feedback) throw httpError(400, 'Qayta ishlash uchun izoh yozing');
    data = { status: 'revision_required', feedback };
  } else if (action === 'accept') {
    const score = Number(req.body.score);
    if (!(score >= 0 && score <= sub.Assignment.maxScore)) throw httpError(400, `Ball 0 dan ${sub.Assignment.maxScore} gacha bo‘lishi kerak`);
    data = { status: 'accepted', score, feedback };
  } else throw httpError(400, 'Noto‘g‘ri amal');

  await sub.update({ ...data, reviewerId: u.id, reviewedAt: new Date() });
  audit(req, `submission_${action}`, 'Submission', sub.id, { score: data.score });
  if (action !== 'start' || feedback) {
    await notify(sub.userId, {
      type: 'review',
      title: `«${sub.Assignment.title}» ${STATUS_TEXT[sub.status]}`,
      body: [data.score != null && `Ball: ${data.score} / ${sub.Assignment.maxScore}`, feedback && `Izoh: ${feedback}`].filter(Boolean).join('\n'),
      link: `/cabinet/assignments/${sub.assignmentId}`,
    });
  }
  res.json(sub);
};

exports.remove = async (req, res) => {
  const sub = await Submission.findByPk(req.params.id, {
    include: [{ model: User, attributes: ['id', 'schoolId'] }, { model: Assignment, attributes: ['id', 'courseId'] }],
  });
  if (!sub) throw httpError(404, 'Javob topilmadi');
  await assertCanAccess(req.user, sub);
  await sub.destroy();
  audit(req, 'delete', 'Submission', sub.id);
  res.json({ message: 'O‘chirildi' });
};
