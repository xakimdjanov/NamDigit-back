const { CourseMentor, Enrollment, Module, Lesson, LessonProgress } = require('../models');
const { httpError } = require('./http');

// Mentorga biriktirilgan kurslar
exports.mentorCourseIds = async (userId) =>
  (await CourseMentor.findAll({ where: { userId }, attributes: ['courseId'] })).map((r) => r.courseId);

exports.canManageCourse = async (user, courseId) =>
  user.role === 'superadmin' || (user.role === 'mentor' && Boolean(await CourseMentor.findOne({ where: { userId: user.id, courseId } })));

exports.assertManageCourse = async (user, courseId) => {
  if (!courseId || !(await exports.canManageCourse(user, courseId))) throw httpError(403, 'Bu kursni boshqarishga ruxsat yo‘q');
};

exports.isEnrolled = async (userId, courseId) =>
  Boolean(await Enrollment.findOne({ where: { userId, courseId, status: 'approved' } }));

exports.courseIdOfModule = async (moduleId) => (await Module.findByPk(moduleId, { attributes: ['courseId'] }))?.courseId;

exports.courseIdOfLesson = async (lessonId) =>
  (await Lesson.findByPk(lessonId, { attributes: ['id'], include: { model: Module, attributes: ['courseId'] } }))?.Module?.courseId;

// Kurslardagi darslar: { courseId: [lessonId, ...] }
exports.lessonsByCourse = async (courseIds) => {
  const lessons = await Lesson.findAll({ attributes: ['id'], include: { model: Module, attributes: ['courseId'], where: { courseId: courseIds } } });
  const map = {};
  lessons.forEach((l) => { (map[l.Module.courseId] ||= []).push(l.id); });
  return map;
};

// O'quvchi progressi: { courseId: { done, total, percent } }
exports.courseProgress = async (userId, courseIds) => {
  if (!courseIds.length) return {};
  const byCourse = await exports.lessonsByCourse(courseIds);
  const allLessons = Object.values(byCourse).flat();
  const done = new Set((await LessonProgress.findAll({ where: { userId, lessonId: allLessons }, attributes: ['lessonId'] })).map((p) => p.lessonId));
  return Object.fromEntries(courseIds.map((id) => {
    const lessons = byCourse[id] || [];
    const d = lessons.filter((l) => done.has(l)).length;
    return [id, { done: d, total: lessons.length, percent: lessons.length ? Math.round((d / lessons.length) * 100) : 0 }];
  }));
};
