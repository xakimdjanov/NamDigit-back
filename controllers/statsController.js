const { Op } = require('sequelize');
const {
  User, School, Course, Assignment, Submission, Project, Event, Enrollment, Message, ClubMeeting, Attendance, CourseMentor, LessonProgress,
} = require('../models');
const access = require('../utils/access');

const monthKey = (d) => new Date(d).toISOString().slice(0, 7);
const lastMonths = (n = 12) => Array.from({ length: n }, (_, i) => {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (n - 1 - i));
  return d.toISOString().slice(0, 7);
});

// Oylik o'sish: ro'yxatdan o'tgan o'quvchilar va yuborilgan javoblar
const monthlyGrowth = async (schoolId) => {
  const since = new Date(); since.setMonth(since.getMonth() - 11); since.setDate(1);
  const studentWhere = { role: 'student', ...(schoolId && { schoolId }) };
  const [users, subs] = await Promise.all([
    User.findAll({ where: { ...studentWhere, createdAt: { [Op.gte]: since } }, attributes: ['createdAt'] }),
    Submission.findAll({ where: { createdAt: { [Op.gte]: since } }, attributes: ['createdAt'], include: { model: User, where: studentWhere, attributes: [] } }),
  ]);
  return lastMonths().map((m) => ({
    month: m,
    students: users.filter((u) => monthKey(u.createdAt) === m).length,
    submissions: subs.filter((s) => monthKey(s.createdAt) === m).length,
  }));
};

const unreadFor = (studentWhere) => Message.count({
  where: { isRead: false, senderId: { [Op.col]: 'Message.studentId' } },
  include: { model: User, as: 'student', attributes: [], where: studentWhere },
});

// GET /stats/dashboard — rolga mos ko'rsatkichlar
exports.dashboard = async (req, res) => {
  const u = req.user;

  if (u.role === 'coordinator') {
    const sw = { role: 'student', schoolId: u.schoolId };
    const [students, clubMembers, leaders, pendingStudents, pendingEnrollments, pendingSubmissions, unreadMessages, meetings, projects, growth] = await Promise.all([
      User.count({ where: { ...sw, status: 'active' } }),
      User.count({ where: { ...sw, clubMember: true } }),
      User.count({ where: { ...sw, isLeader: true } }),
      User.count({ where: { ...sw, status: 'pending', isVerified: true } }),
      Enrollment.count({ where: { status: 'pending' }, include: { model: User, where: sw, attributes: [] } }),
      Submission.count({ where: { status: ['submitted', 'under_review'] }, include: { model: User, where: sw, attributes: [] } }),
      unreadFor(sw),
      ClubMeeting.count({ where: { schoolId: u.schoolId } }),
      Project.count({ where: { schoolId: u.schoolId, status: 'approved' } }),
      monthlyGrowth(u.schoolId),
    ]);
    return res.json({ cards: { students, clubMembers, leaders, pendingStudents, pendingEnrollments, pendingSubmissions, unreadMessages, meetings, projects }, growth });
  }

  if (u.role === 'mentor') {
    const courseIds = await access.mentorCourseIds(u.id);
    const assignmentIds = (await Assignment.findAll({ where: { courseId: courseIds }, attributes: ['id'] })).map((a) => a.id);
    const [students, pendingEnrollments, pendingSubmissions, reviewed] = await Promise.all([
      Enrollment.count({ where: { courseId: courseIds, status: 'approved' } }),
      Enrollment.count({ where: { courseId: courseIds, status: 'pending' } }),
      Submission.count({ where: { assignmentId: assignmentIds, status: ['submitted', 'under_review'] } }),
      Submission.count({ where: { reviewerId: u.id } }),
    ]);
    return res.json({ cards: { courses: courseIds.length, students, assignments: assignmentIds.length, pendingEnrollments, pendingSubmissions, reviewed } });
  }

  const [schools, activeClubs, students, activeCourses, mentors, coordinators, assignments, projects, events, applications, pendingProjects, pendingSubmissions, schoolsList, counts, growth] = await Promise.all([
    School.count({ where: { status: 'active' } }),
    School.count({ where: { status: 'active', clubStatus: 'active' } }),
    User.count({ where: { role: 'student', status: 'active' } }),
    Course.count({ where: { status: ['enrollment_open', 'in_progress'] } }),
    User.count({ where: { role: 'mentor', status: 'active' } }),
    User.count({ where: { role: 'coordinator', status: 'active' } }),
    Assignment.count(),
    Project.count({ where: { status: 'approved' } }),
    Event.count({ where: { status: 'upcoming' } }),
    User.count({ where: { role: 'coordinator', status: 'pending', isVerified: true } }),
    Project.count({ where: { status: 'pending' } }),
    Submission.count({ where: { status: ['submitted', 'under_review'] } }),
    School.findAll({ where: { status: 'active' }, attributes: ['id', 'number'] }),
    User.count({ where: { role: 'student', status: 'active', schoolId: { [Op.ne]: null } }, group: ['schoolId'] }),
    monthlyGrowth(),
  ]);
  const schoolActivity = schoolsList
    .map((s) => ({ school: `${s.number}-maktab`, students: Number(counts.find((c) => c.schoolId === s.id)?.count || 0) }))
    .sort((a, b) => b.students - a.students).slice(0, 15);
  res.json({
    cards: { schools, activeClubs, students, activeCourses, mentors, coordinators, assignments, projects, certificates: 0, events, applications, pendingProjects, pendingSubmissions },
    targets: { schools: '100%', students: 5000, projects: 100, graduates: 1000 },
    schoolActivity, growth,
  });
};

// GET /stats/me — o'quvchi kabineti
exports.me = async (req, res) => {
  const uid = req.user.id;
  const enrollments = await Enrollment.findAll({ where: { userId: uid, status: 'approved' }, include: { model: Course, attributes: ['id', 'title', 'status'] } });
  const progress = await access.courseProgress(uid, enrollments.map((e) => e.courseId));
  const values = Object.values(progress);
  const [accepted, submitted, projects, unread] = await Promise.all([
    Submission.count({ where: { userId: uid, status: 'accepted' } }),
    Submission.count({ where: { userId: uid } }),
    Project.count({ where: { ownerId: uid, status: { [Op.ne]: 'draft' } } }),
    Message.count({ where: { studentId: uid, senderId: { [Op.ne]: uid }, isRead: false } }),
  ]);
  // Yaqinlashayotgan darslar: har bir kursdagi navbatdagi tugatilmagan dars + klub uchrashuvlari
  const { Lesson, Module } = require('../models');
  const doneIds = new Set((await LessonProgress.findAll({ where: { userId: uid }, attributes: ['lessonId'] })).map((p) => p.lessonId));
  const nextLessons = [];
  for (const e of enrollments) {
    const lessons = await Lesson.findAll({
      attributes: ['id', 'title', 'durationMin'], include: { model: Module, attributes: ['title', 'order'], where: { courseId: e.courseId } },
      order: [[Module, 'order', 'ASC'], [Module, 'id', 'ASC'], ['order', 'ASC'], ['id', 'ASC']],
    });
    const next = lessons.find((l) => !doneIds.has(l.id));
    if (next) nextLessons.push({ id: next.id, title: next.title, module: next.Module.title, durationMin: next.durationMin, course: { id: e.Course.id, title: e.Course.title }, progress: progress[e.courseId] });
  }
  const meetings = req.user.schoolId ? await ClubMeeting.findAll({ where: { schoolId: req.user.schoolId, date: { [Op.gte]: new Date() } }, order: [['date', 'ASC']], limit: 3 }) : [];
  res.json({
    nextLessons, meetings,
    activeCourses: enrollments.filter((e) => !['completed', 'archived'].includes(e.Course.status)).length,
    overallProgress: values.length ? Math.round(values.reduce((s, p) => s + p.percent, 0) / values.length) : 0,
    accepted, submitted, projects, certificates: 0, unreadMessages: unread,
  });
};

/* ---------------- Hisobotlar ---------------- */

// GET /reports/schools
exports.schoolsReport = async (req, res) => {
  const [schools, byRole, club, enroll, accepted, projects, meetings] = await Promise.all([
    School.findAll({ order: [['number', 'ASC']] }),
    User.count({ where: { status: 'active' }, group: ['schoolId', 'role'] }),
    User.count({ where: { clubMember: true }, group: ['schoolId'] }),
    Enrollment.count({ where: { status: 'approved' }, include: { model: User, attributes: [] }, group: ['User.schoolId'] }),
    Submission.count({ where: { status: 'accepted' }, include: { model: User, attributes: [] }, group: ['User.schoolId'] }),
    Project.count({ where: { status: 'approved' }, group: ['schoolId'] }),
    ClubMeeting.count({ group: ['schoolId'] }),
  ]);
  const n = (arr, id, key = 'schoolId') => Number(arr.find((x) => x[key] === id)?.count || 0);
  res.json(schools.map((s) => ({
    id: s.id, number: s.number, name: s.name, status: s.status, clubStatus: s.clubStatus,
    students: Number(byRole.find((r) => r.schoolId === s.id && r.role === 'student')?.count || 0),
    coordinators: Number(byRole.find((r) => r.schoolId === s.id && r.role === 'coordinator')?.count || 0),
    clubMembers: n(club, s.id),
    enrollments: n(enroll, s.id),
    accepted: n(accepted, s.id),
    projects: n(projects, s.id),
    meetings: n(meetings, s.id),
  })));
};

// GET /reports/courses — kurslarni yakunlash foizi
exports.coursesReport = async (req, res) => {
  const courses = await Course.findAll({ order: [['createdAt', 'DESC']] });
  const ids = courses.map((c) => c.id);
  const [lessons, enrollments, assignments] = await Promise.all([
    access.lessonsByCourse(ids),
    Enrollment.findAll({ where: { courseId: ids, status: 'approved' }, attributes: ['userId', 'courseId'] }),
    Assignment.findAll({ where: { courseId: ids }, attributes: ['id', 'courseId'] }),
  ]);
  const progress = await LessonProgress.findAll({ where: { lessonId: Object.values(lessons).flat() }, attributes: ['userId', 'lessonId'] });
  const subs = await Submission.findAll({ where: { assignmentId: assignments.map((a) => a.id) }, attributes: ['assignmentId', 'status'] });
  res.json(courses.map((c) => {
    const ls = new Set(lessons[c.id] || []);
    const students = enrollments.filter((e) => e.courseId === c.id);
    const percents = students.map((e) => (ls.size ? progress.filter((p) => p.userId === e.userId && ls.has(p.lessonId)).length / ls.size : 0));
    const aIds = new Set(assignments.filter((a) => a.courseId === c.id).map((a) => a.id));
    const cs = subs.filter((s) => aIds.has(s.assignmentId));
    return {
      id: c.id, title: c.title, status: c.status, lessons: ls.size, students: students.length, assignments: aIds.size,
      avgProgress: percents.length ? Math.round((percents.reduce((a, b) => a + b, 0) / percents.length) * 100) : 0,
      completed: percents.filter((p) => p >= 1).length,
      submissions: cs.length, accepted: cs.filter((s) => s.status === 'accepted').length,
    };
  }));
};

// GET /reports/mentors — mentorlar faoliyati
exports.mentorsReport = async (req, res) => {
  const mentors = await User.findAll({ where: { role: 'mentor' }, attributes: ['id', 'fullName', 'specialty', 'status', 'lastLoginAt'] });
  const [links, reviewed] = await Promise.all([
    CourseMentor.findAll(),
    Submission.count({ where: { reviewerId: mentors.map((m) => m.id) }, group: ['reviewerId'] }),
  ]);
  const students = await Enrollment.count({ where: { status: 'approved', courseId: links.map((l) => l.courseId) }, group: ['courseId'] });
  res.json(mentors.map((m) => {
    const courseIds = links.filter((l) => l.userId === m.id).map((l) => l.courseId);
    return {
      ...m.toJSON(), courses: courseIds.length,
      students: courseIds.reduce((s, id) => s + Number(students.find((x) => x.courseId === id)?.count || 0), 0),
      reviewed: Number(reviewed.find((r) => r.reviewerId === m.id)?.count || 0),
    };
  }));
};

// GET /reports/students?schoolId= — o'quvchilar faolligi (koordinator — o'z maktabi)
exports.studentsReport = async (req, res) => {
  const schoolId = req.user.role === 'coordinator' ? req.user.schoolId : req.query.schoolId;
  const students = await User.findAll({
    where: { role: 'student', status: 'active', ...(schoolId && { schoolId }) },
    attributes: ['id', 'fullName', 'grade', 'clubMember', 'isLeader', 'lastLoginAt', 'createdAt'],
    include: { model: School, attributes: ['number'] },
    order: [['lastName', 'ASC']],
    limit: 5000,
  });
  const ids = students.map((s) => s.id);
  const [enr, subs, att] = await Promise.all([
    Enrollment.count({ where: { userId: ids, status: 'approved' }, group: ['userId'] }),
    Submission.findAll({ where: { userId: ids }, attributes: ['userId', 'status', 'score'] }),
    Attendance.count({ where: { userId: ids, present: true }, group: ['userId'] }),
  ]);
  res.json(students.map((s) => {
    const mine = subs.filter((x) => x.userId === s.id);
    return {
      id: s.id, fullName: s.fullName, school: s.School?.number, grade: s.grade, clubMember: s.clubMember, isLeader: s.isLeader,
      courses: Number(enr.find((e) => e.userId === s.id)?.count || 0),
      submissions: mine.length, accepted: mine.filter((x) => x.status === 'accepted').length,
      score: mine.reduce((a, x) => a + (x.score || 0), 0),
      attendance: Number(att.find((a) => a.userId === s.id)?.count || 0),
      lastLoginAt: s.lastLoginAt,
    };
  }));
};
