const { Op } = require('sequelize');
const { Course, Program, User, Module, Lesson, Assignment, Enrollment, Submission, School, CourseMentor, LessonProgress } = require('../models');
const { httpError } = require('../utils/http');
const access = require('../utils/access');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const bot = require('../bot/bot');
const pick = require('../utils/pick');

const FIELDS = ['title', 'description', 'cover', 'level', 'durationWeeks', 'startsAt', 'status', 'requiresApproval', 'programId'];
const PROGRAM = { model: Program, attributes: ['id', 'name', 'slug', 'color', 'icon'] };
const MENTORS = { model: User, as: 'mentors', attributes: ['id', 'fullName', 'specialty', 'avatar'], through: { attributes: [] } };

// Kurslarga darslar va yozilganlar sonini qo'shadi (+ o'quvchi uchun holati)
const decorate = async (courses, user) => {
  const ids = courses.map((c) => c.id);
  const [lessons, enrolled] = await Promise.all([
    access.lessonsByCourse(ids),
    Enrollment.count({ where: { courseId: ids, status: 'approved' }, group: ['courseId'] }),
  ]);
  let mine = {};
  let progress = {};
  if (user?.role === 'student') {
    const rows = await Enrollment.findAll({ where: { userId: user.id, courseId: ids } });
    mine = Object.fromEntries(rows.map((e) => [e.courseId, e.status]));
    progress = await access.courseProgress(user.id, rows.filter((e) => e.status === 'approved').map((e) => e.courseId));
  }
  return courses.map((c) => ({
    ...c.toJSON(),
    lessonsCount: (lessons[c.id] || []).length,
    studentsCount: Number(enrolled.find((e) => e.courseId === c.id)?.count || 0),
    enrollment: mine[c.id] || null,
    progress: progress[c.id] || null,
  }));
};

// GET /courses?programId=&level=&q= — ochiq katalog
exports.publicList = async (req, res) => {
  const where = { status: Course.VISIBLE };
  if (req.query.programId) where.programId = req.query.programId;
  if (req.query.level) where.level = req.query.level;
  if (req.query.q) where.title = { [Op.iLike]: `%${req.query.q}%` };
  const courses = await Course.findAll({ where, include: [PROGRAM, MENTORS], order: [['createdAt', 'DESC']] });
  res.json(await decorate(courses, req.user));
};

// GET /courses/:id — kurs haqida, modullar va darslar ro'yxati
exports.publicOne = async (req, res) => {
  const course = await Course.findByPk(req.params.id, {
    include: [PROGRAM, MENTORS, {
      model: Module, include: { model: Lesson, attributes: ['id', 'title', 'summary', 'durationMin', 'order', 'videoUrl'] },
    }],
    order: [[Module, 'order', 'ASC'], [Module, 'id', 'ASC'], [Module, Lesson, 'order', 'ASC'], [Module, Lesson, 'id', 'ASC']],
  });
  const canManage = req.user && (await access.canManageCourse(req.user, req.params.id));
  if (!course || (!Course.VISIBLE.includes(course.status) && !canManage)) throw httpError(404, 'Kurs topilmadi');

  const [data] = await decorate([course], req.user);
  data.Modules = data.Modules.map((m) => ({ ...m, Lessons: m.Lessons.map(({ videoUrl, ...l }) => ({ ...l, hasVideo: Boolean(videoUrl) })) }));
  data.assignmentsCount = await Assignment.count({ where: { courseId: course.id } });
  if (req.user?.role === 'student' && data.enrollment === 'approved') {
    const lessonIds = data.Modules.flatMap((m) => m.Lessons.map((l) => l.id));
    const { LessonProgress } = require('../models');
    data.completedLessons = (await LessonProgress.findAll({ where: { userId: req.user.id, lessonId: lessonIds }, attributes: ['lessonId'] })).map((p) => p.lessonId);
  }
  res.json(data);
};

// GET /courses/manage — admin/mentor uchun barcha (yoki biriktirilgan) kurslar
exports.manageList = async (req, res) => {
  const where = {};
  if (req.user.role === 'mentor') where.id = await access.mentorCourseIds(req.user.id);
  if (req.query.status) where.status = req.query.status;
  if (req.query.programId) where.programId = req.query.programId;
  const courses = await Course.findAll({ where, include: [PROGRAM, MENTORS], order: [['createdAt', 'DESC']] });
  const decorated = await decorate(courses);
  const pending = await Enrollment.count({ where: { courseId: courses.map((c) => c.id), status: 'pending' }, group: ['courseId'] });
  res.json(decorated.map((c) => ({ ...c, pendingCount: Number(pending.find((p) => p.courseId === c.id)?.count || 0) })));
};

exports.create = async (req, res) => {
  const data = pick(req.body, FIELDS);
  const title = String(data.title || '').trim();
  if (!title) throw httpError(400, 'Kurs nomi kiritilishi shart');
  data.title = title;

  if (!data.programId) {
    const firstProgram = await Program.findOne({ order: [['order', 'ASC']] });
    if (firstProgram) data.programId = firstProgram.id;
  }

  const course = await Course.create(data);
  audit(req, 'create', 'Course', course.id, { title: course.title });
  res.status(201).json(course);
};

exports.update = async (req, res) => {
  const course = await Course.findByPk(req.params.id);
  if (!course) throw httpError(404, 'Kurs topilmadi');
  const data = pick(req.body, FIELDS);
  if (data.title !== undefined) {
    const title = String(data.title || '').trim();
    if (!title) throw httpError(400, 'Kurs nomi bo‘sh bo‘lishi mumkin emas');
    data.title = title;
  }
  if (req.user.role === 'mentor') { delete data.status; delete data.programId; } // holatni super admin boshqaradi
  const before = course.status;
  await course.update(data);
  audit(req, 'update', 'Course', course.id, { status: before !== course.status ? [before, course.status] : undefined });
  res.json(course);
};

exports.remove = async (req, res) => {
  const course = await Course.findByPk(req.params.id);
  if (!course) throw httpError(404, 'Kurs topilmadi');
  const id = course.id;

  // Kursga o'quvchilar yozilgan bo'lsa ham butunlay tozalab o'chirish
  await Promise.all([
    Enrollment.destroy({ where: { courseId: id } }).catch(() => {}),
    CourseMentor.destroy({ where: { courseId: id } }).catch(() => {}),
  ]);

  const assignments = await Assignment.findAll({ where: { courseId: id }, attributes: ['id'] });
  if (assignments.length) {
    const aIds = assignments.map((a) => a.id);
    await Submission.destroy({ where: { assignmentId: aIds } }).catch(() => {});
    await Assignment.destroy({ where: { id: aIds } }).catch(() => {});
  }

  const modules = await Module.findAll({ where: { courseId: id }, attributes: ['id'] });
  if (modules.length) {
    const mIds = modules.map((m) => m.id);
    const lessons = await Lesson.findAll({ where: { moduleId: mIds }, attributes: ['id'] });
    if (lessons.length) {
      const lIds = lessons.map((l) => l.id);
      await LessonProgress.destroy({ where: { lessonId: lIds } }).catch(() => {});
      await Lesson.destroy({ where: { id: lIds } }).catch(() => {});
    }
    await Module.destroy({ where: { id: mIds } }).catch(() => {});
  }

  await course.destroy();
  audit(req, 'delete', 'Course', id, { title: course.title });
  res.json({ message: 'O‘chirildi' });
};

// PUT /courses/:id/mentors { mentorIds } — mentor biriktirish
exports.setMentors = async (req, res) => {
  const course = await Course.findByPk(req.params.id);
  if (!course) throw httpError(404, 'Kurs topilmadi');
  const mentors = await User.findAll({ where: { id: req.body.mentorIds || [], role: 'mentor' } });
  await course.setMentors(mentors);
  audit(req, 'assign_mentors', 'Course', course.id, { mentorIds: mentors.map((m) => m.id) });
  await notify(mentors.map((m) => m.id), { type: 'course', title: 'Sizga kurs biriktirildi', body: course.title, link: `/courses/${course.id}`, telegram: true });
  res.json(await Course.findByPk(course.id, { include: [MENTORS] }));
};

// GET /courses/:id/results — kurs natijalari (o'quvchilar progressi)
exports.results = async (req, res) => {
  const course = await Course.findByPk(req.params.id);
  if (!course) throw httpError(404, 'Kurs topilmadi');
  const coord = req.user.role === 'coordinator';
  if (!coord) await access.assertManageCourse(req.user, course.id);

  const enrollments = await Enrollment.findAll({
    where: { courseId: course.id, status: 'approved' },
    include: { model: User, attributes: ['id', 'fullName', 'grade', 'schoolId'], where: coord ? { schoolId: req.user.schoolId } : undefined, include: { model: School, attributes: ['id', 'number', 'name'] } },
  });
  const lessonIds = (await access.lessonsByCourse([course.id]))[course.id] || [];
  const assignmentIds = (await Assignment.findAll({ where: { courseId: course.id }, attributes: ['id'] })).map((a) => a.id);
  const { LessonProgress } = require('../models');
  const userIds = enrollments.map((e) => e.userId);
  const [done, subs] = await Promise.all([
    LessonProgress.count({ where: { userId: userIds, lessonId: lessonIds }, group: ['userId'] }),
    Submission.findAll({ where: { userId: userIds, assignmentId: assignmentIds }, attributes: ['userId', 'status', 'score'] }),
  ]);
  res.json({
    course: { id: course.id, title: course.title, lessons: lessonIds.length, assignments: assignmentIds.length },
    students: enrollments.map((e) => {
      const d = Number(done.find((x) => x.userId === e.userId)?.count || 0);
      const mine = subs.filter((s) => s.userId === e.userId);
      return {
        user: e.User,
        progress: lessonIds.length ? Math.round((d / lessonIds.length) * 100) : 0,
        lessonsDone: d,
        accepted: mine.filter((s) => s.status === 'accepted').length,
        score: mine.reduce((sum, s) => sum + (s.score || 0), 0),
      };
    }),
  });
};

// POST /courses/:id/enroll — kursga ariza
exports.enroll = async (req, res) => {
  const course = await Course.findByPk(req.params.id, { include: MENTORS });
  if (!course || course.status !== 'enrollment_open') throw httpError(400, 'Bu kursga hozir qabul ochiq emas');
  const existing = await Enrollment.findOne({ where: { userId: req.user.id, courseId: course.id } });
  if (existing && existing.status !== 'rejected') throw httpError(409, 'Siz bu kursga allaqachon ariza yuborgansiz');

  const status = course.requiresApproval ? 'pending' : 'approved';
  const enrollment = existing
    ? await existing.update({ status, decidedAt: status === 'approved' ? new Date() : null })
    : await Enrollment.create({ userId: req.user.id, courseId: course.id, status, decidedAt: status === 'approved' ? new Date() : null });

  if (status === 'pending') {
    const coords = await User.findAll({ where: { role: 'coordinator', schoolId: req.user.schoolId, status: 'active' }, attributes: ['id'] });
    await notify([...coords.map((c) => c.id), ...course.mentors.map((m) => m.id)], {
      type: 'enrollment', title: 'Kursga yangi ariza', body: `${req.user.fullName} — ${course.title}`, link: '/enrollments', telegram: false,
    });
    bot.notifyModeration({
      title: 'Kursga yangi ariza (Moderatsiya)',
      user: req.user,
      phone: req.user.phone,
      extraText: `Kurs: "${course.title}"`,
    });
  } else {
    await notify(req.user.id, { type: 'enrollment', title: 'Kursga qabul qilindingiz', body: course.title, link: `/cabinet/courses/${course.id}` });
  }
  res.status(201).json(enrollment);
};
