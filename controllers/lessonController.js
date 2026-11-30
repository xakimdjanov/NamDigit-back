const { Lesson, Module, Course, Assignment, LessonProgress } = require('../models');
const { httpError } = require('../utils/http');
const access = require('../utils/access');
const audit = require('../utils/audit');
const pick = require('../utils/pick');

const FIELDS = ['title', 'summary', 'content', 'videoUrl', 'pdfUrl', 'links', 'code', 'codeLang', 'durationMin', 'order', 'moduleId'];

const loadLesson = async (id) => {
  const lesson = await Lesson.findByPk(id, { include: { model: Module, include: { model: Course, attributes: ['id', 'title', 'status'] } } });
  if (!lesson) throw httpError(404, 'Dars topilmadi');
  return lesson;
};

// GET /lessons/:id — faqat kursga qabul qilingan o'quvchi yoki kurs xodimi
exports.getOne = async (req, res) => {
  const lesson = await loadLesson(req.params.id);
  const courseId = lesson.Module.courseId;
  const manage = await access.canManageCourse(req.user, courseId);
  if (!manage && !(req.user.role === 'student' && (await access.isEnrolled(req.user.id, courseId))))
    throw httpError(403, 'Darsni ko‘rish uchun kursga qabul qilinishingiz kerak');

  // Kurs ichidagi tartib: oldingi / keyingi dars
  const all = await Lesson.findAll({
    attributes: ['id', 'title'], include: { model: Module, attributes: ['order'], where: { courseId } },
    order: [[Module, 'order', 'ASC'], [Module, 'id', 'ASC'], ['order', 'ASC'], ['id', 'ASC']],
  });
  const idx = all.findIndex((l) => l.id === lesson.id);
  const assignments = await Assignment.findAll({ where: { lessonId: lesson.id }, attributes: ['id', 'title', 'type', 'maxScore', 'deadline'] });
  const completed = req.user.role === 'student' && Boolean(await LessonProgress.findOne({ where: { userId: req.user.id, lessonId: lesson.id } }));

  res.json({
    ...lesson.toJSON(), assignments, completed,
    prev: all[idx - 1] ? { id: all[idx - 1].id, title: all[idx - 1].title } : null,
    next: all[idx + 1] ? { id: all[idx + 1].id, title: all[idx + 1].title } : null,
  });
};

exports.create = async (req, res) => {
  await access.assertManageCourse(req.user, await access.courseIdOfModule(req.body.moduleId));
  const lesson = await Lesson.create(pick(req.body, FIELDS));
  audit(req, 'create', 'Lesson', lesson.id, { title: lesson.title });
  res.status(201).json(lesson);
};

exports.update = async (req, res) => {
  const lesson = await loadLesson(req.params.id);
  await access.assertManageCourse(req.user, lesson.Module.courseId);
  const data = pick(req.body, FIELDS);
  if (data.moduleId) await access.assertManageCourse(req.user, await access.courseIdOfModule(data.moduleId));
  await lesson.update(data);
  audit(req, 'update', 'Lesson', lesson.id);
  res.json(lesson);
};

exports.remove = async (req, res) => {
  const lesson = await loadLesson(req.params.id);
  await access.assertManageCourse(req.user, lesson.Module.courseId);
  await lesson.destroy();
  audit(req, 'delete', 'Lesson', lesson.id, { title: lesson.title });
  res.json({ message: 'O‘chirildi' });
};

// POST/DELETE /lessons/:id/complete — darsni tugatildi deb belgilash (progress)
exports.complete = async (req, res) => {
  const lesson = await loadLesson(req.params.id);
  const courseId = lesson.Module.courseId;
  if (!(await access.isEnrolled(req.user.id, courseId))) throw httpError(403, 'Kursga qabul qilinmagansiz');
  if (req.method === 'DELETE') await LessonProgress.destroy({ where: { userId: req.user.id, lessonId: lesson.id } });
  else await LessonProgress.findOrCreate({ where: { userId: req.user.id, lessonId: lesson.id } });
  res.json({ completed: req.method !== 'DELETE', progress: (await access.courseProgress(req.user.id, [courseId]))[courseId] });
};
