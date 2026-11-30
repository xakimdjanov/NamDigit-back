const { Op } = require('sequelize');
const { Assignment, Course, Lesson, Submission, Enrollment, User, CourseMentor } = require('../models');
const { httpError } = require('../utils/http');
const access = require('../utils/access');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const pick = require('../utils/pick');

const FIELDS = ['title', 'description', 'type', 'questions', 'answer', 'maxScore', 'deadline', 'criteria', 'submissionTypes', 'courseId', 'lessonId'];
const SUBMIT_TYPES = ['text', 'github', 'figma', 'file', 'image', 'video'];

const clean = (body) => {
  const data = pick(body, FIELDS);
  if (Array.isArray(data.questions)) {
    data.questions = data.questions.map((q) => ({ text: String(q.text || ''), options: (q.options || []).map(String), correct: Number(q.correct) || 0 }));
  }
  if (Array.isArray(data.submissionTypes)) data.submissionTypes = data.submissionTypes.filter((t) => SUBMIT_TYPES.includes(t));
  if (data.type === 'test') data.submissionTypes = [];
  return data;
};

// O'quvchiga to'g'ri javoblar ko'rsatilmaydi
const publicView = (a) => {
  const j = a.toJSON();
  delete j.answer;
  j.questions = (j.questions || []).map(({ correct, ...q }) => q);
  return j;
};

const COURSE = { model: Course, attributes: ['id', 'title'] };
const LESSON = { model: Lesson, attributes: ['id', 'title'] };

// GET /assignments/manage?courseId= — admin/mentor
exports.manageList = async (req, res) => {
  const where = {};
  if (req.user.role === 'mentor') where.courseId = await access.mentorCourseIds(req.user.id);
  if (req.query.courseId) {
    if (req.user.role === 'mentor') await access.assertManageCourse(req.user, req.query.courseId);
    where.courseId = req.query.courseId;
  }
  const list = await Assignment.findAll({ where, include: [COURSE, LESSON], order: [['createdAt', 'DESC']] });
  const ids = list.map((a) => a.id);
  const [total, pending] = await Promise.all([
    Submission.count({ where: { assignmentId: ids }, group: ['assignmentId'] }),
    Submission.count({ where: { assignmentId: ids, status: ['submitted', 'under_review'] }, group: ['assignmentId'] }),
  ]);
  const n = (arr, id) => Number(arr.find((x) => x.assignmentId === id)?.count || 0);
  res.json(list.map((a) => ({ ...a.toJSON(), submissions: n(total, a.id), pending: n(pending, a.id) })));
};

// GET /assignments/my — o'quvchining barcha topshiriqlari va holati
exports.my = async (req, res) => {
  const courseIds = (await Enrollment.findAll({ where: { userId: req.user.id, status: 'approved' }, attributes: ['courseId'] })).map((e) => e.courseId);
  const list = await Assignment.findAll({ where: { courseId: courseIds }, include: [COURSE, LESSON], order: [['deadline', 'ASC NULLS LAST'], ['createdAt', 'DESC']] });
  const subs = await Submission.findAll({ where: { userId: req.user.id, assignmentId: list.map((a) => a.id) } });
  res.json(list.map((a) => {
    const s = subs.find((x) => x.assignmentId === a.id);
    return { ...publicView(a), submission: s ? { id: s.id, status: s.status, score: s.score, updatedAt: s.updatedAt } : null, myStatus: s?.status || 'not_started' };
  }));
};

// GET /assignments/:id
exports.getOne = async (req, res) => {
  const a = await Assignment.findByPk(req.params.id, { include: [COURSE, LESSON] });
  if (!a) throw httpError(404, 'Topshiriq topilmadi');
  if (await access.canManageCourse(req.user, a.courseId)) return res.json(a);
  if (req.user.role !== 'student' || !(await access.isEnrolled(req.user.id, a.courseId))) throw httpError(403, 'Ruxsat yo‘q');
  const submission = await Submission.findOne({ where: { assignmentId: a.id, userId: req.user.id }, include: { model: User, as: 'reviewer', attributes: ['id', 'fullName'] } });
  res.json({ ...publicView(a), submission });
};

exports.create = async (req, res) => {
  const data = clean(req.body);
  await access.assertManageCourse(req.user, data.courseId);
  const a = await Assignment.create(data);
  audit(req, 'create', 'Assignment', a.id, { title: a.title });
  const students = await Enrollment.findAll({ where: { courseId: a.courseId, status: 'approved' }, attributes: ['userId'] });
  await notify(students.map((s) => s.userId), {
    type: 'assignment', title: 'Yangi topshiriq berildi', body: `${a.title}${a.deadline ? ` — muddat: ${new Date(a.deadline).toLocaleDateString('uz-UZ')}` : ''}`, link: `/cabinet/assignments/${a.id}`,
  });
  res.status(201).json(a);
};

exports.update = async (req, res) => {
  const a = await Assignment.findByPk(req.params.id);
  if (!a) throw httpError(404, 'Topshiriq topilmadi');
  await access.assertManageCourse(req.user, a.courseId);
  const data = clean(req.body);
  delete data.courseId;
  if (data.deadline && new Date(data.deadline) > new Date()) data.reminderSent = false;
  await a.update(data);
  audit(req, 'update', 'Assignment', a.id);
  res.json(a);
};

exports.remove = async (req, res) => {
  const a = await Assignment.findByPk(req.params.id);
  if (!a) throw httpError(404, 'Topshiriq topilmadi');
  await access.assertManageCourse(req.user, a.courseId);
  await a.destroy();
  audit(req, 'delete', 'Assignment', a.id, { title: a.title });
  res.json({ message: 'O‘chirildi' });
};

const isUrl = (v, host) => {
  try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) && (!host || u.hostname.endsWith(host)); } catch { return false; }
};

// POST /assignments/:id/submit — o'quvchi javob yuboradi
exports.submit = async (req, res) => {
  const a = await Assignment.findByPk(req.params.id, { include: COURSE });
  if (!a) throw httpError(404, 'Topshiriq topilmadi');
  if (!(await access.isEnrolled(req.user.id, a.courseId))) throw httpError(403, 'Kursga qabul qilinmagansiz');

  const existing = await Submission.findOne({ where: { assignmentId: a.id, userId: req.user.id } });
  if (existing && a.type === 'task' && ['accepted', 'under_review'].includes(existing.status))
    throw httpError(400, existing.status === 'accepted' ? 'Topshiriq allaqachon qabul qilingan' : 'Javobingiz tekshirilmoqda');
  if (a.deadline && new Date(a.deadline) < new Date() && existing?.status !== 'revision_required')
    throw httpError(400, 'Topshirish muddati tugagan');

  let data;
  let result = null;
  if (a.type === 'test') {
    const answers = Array.isArray(req.body.answers) ? req.body.answers.map((x) => (x === null || x === undefined ? null : Number(x))) : [];
    const total = a.questions.length;
    const correct = a.questions.filter((q, i) => answers[i] === q.correct).length;
    const score = total ? Math.round((correct / total) * a.maxScore) : 0;
    data = { answers, score, status: 'accepted', reviewedAt: new Date() };
    result = { correct, total, score };
  } else {
    const b = req.body;
    data = {
      text: String(b.text || '').trim() || null,
      githubUrl: b.githubUrl || null, figmaUrl: b.figmaUrl || null, videoUrl: b.videoUrl || null,
      fileUrl: b.fileUrl || null, imageUrl: b.imageUrl || null,
    };
    const allowed = a.submissionTypes?.length ? a.submissionTypes : ['text'];
    const given = { text: data.text, github: data.githubUrl, figma: data.figmaUrl, video: data.videoUrl, file: data.fileUrl, image: data.imageUrl };
    if (!allowed.some((t) => given[t])) throw httpError(400, 'Javobni kiriting yoki fayl/havola biriktiring');
    if (data.githubUrl && !isUrl(data.githubUrl, 'github.com')) throw httpError(400, 'GitHub havolasi noto‘g‘ri');
    if (data.figmaUrl && !isUrl(data.figmaUrl, 'figma.com')) throw httpError(400, 'Figma havolasi noto‘g‘ri');
    if (data.videoUrl && !isUrl(data.videoUrl)) throw httpError(400, 'Video havolasi noto‘g‘ri');
    Object.assign(data, { status: 'submitted', score: null, reviewerId: null, reviewedAt: null });
    if (a.answer && data.text && data.text.toLowerCase() === a.answer.trim().toLowerCase()) {
      Object.assign(data, { status: 'accepted', score: a.maxScore, reviewedAt: new Date(), feedback: 'Avtomatik tekshirildi: javob to‘g‘ri' });
      result = { ok: true };
    }
  }

  const submission = existing
    ? await existing.update({ ...data, attempts: existing.attempts + 1 })
    : await Submission.create({ ...data, assignmentId: a.id, userId: req.user.id });

  if (submission.status === 'submitted') {
    const [mentors, coords] = await Promise.all([
      CourseMentor.findAll({ where: { courseId: a.courseId }, attributes: ['userId'] }),
      User.findAll({ where: { role: 'coordinator', schoolId: req.user.schoolId, status: 'active' }, attributes: ['id'] }),
    ]);
    await notify([...mentors.map((m) => m.userId), ...coords.map((c) => c.id)], {
      type: 'submission', title: 'Tekshirish uchun yangi javob', body: `${req.user.fullName} — ${a.title}`, link: '/submissions', telegram: false,
    });
  }
  res.status(existing ? 200 : 201).json({ submission, result });
};

// Muddat yaqinlashganda eslatma (har soatda ishga tushadi)
exports.deadlineReminders = async () => {
  const soon = await Assignment.findAll({
    where: { reminderSent: false, deadline: { [Op.between]: [new Date(), new Date(Date.now() + 24 * 3600e3)] } },
  });
  for (const a of soon) {
    const [enrolled, submitted] = await Promise.all([
      Enrollment.findAll({ where: { courseId: a.courseId, status: 'approved' }, attributes: ['userId'] }),
      Submission.findAll({ where: { assignmentId: a.id }, attributes: ['userId'] }),
    ]);
    const done = new Set(submitted.map((s) => s.userId));
    await notify(enrolled.map((e) => e.userId).filter((id) => !done.has(id)), {
      type: 'deadline', title: 'Topshiriq muddati yaqinlashmoqda', body: `${a.title} — ${new Date(a.deadline).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' })}`, link: `/cabinet/assignments/${a.id}`,
    });
    await a.update({ reminderSent: true });
  }
};
