const sequelize = require('../config/db');

const names = [
  'User', 'School', 'Program', 'Course', 'CourseMentor', 'Module', 'Lesson', 'Assignment', 'Submission',
  'Enrollment', 'LessonProgress', 'Project', 'News', 'Event', 'EventRegistration', 'ClubMeeting', 'Attendance',
  'MonthlyReport', 'Message', 'Notification', 'AuditLog', 'LoginHistory', 'Otp', 'TelegramSession', 'Setting', 'RefreshToken',
];
const m = Object.fromEntries(names.map((n) => [n, require(`./${n}`)]));
const {
  User, School, Program, Course, CourseMentor, Module, Lesson, Assignment, Submission, Enrollment, LessonProgress,
  Project, News, Event, EventRegistration, ClubMeeting, Attendance, MonthlyReport, Message, Notification, AuditLog,
  LoginHistory, Otp, TelegramSession, RefreshToken,
} = m;

const cascade = { onDelete: 'CASCADE' };
const setNull = { onDelete: 'SET NULL' };
const has = (A, B, fk, opts = cascade, as) => {
  A.hasMany(B, { foreignKey: fk, ...opts, ...(as && { as: as[0] }) });
  B.belongsTo(A, { foreignKey: fk, ...(as && { as: as[1] }) });
};

// Maktab
has(School, User, 'schoolId', setNull);
has(School, Project, 'schoolId', setNull);
has(School, ClubMeeting, 'schoolId');
has(School, MonthlyReport, 'schoolId');

// O'quv kontenti: Program -> Course -> Module -> Lesson
has(Program, Course, 'programId', setNull);
has(Program, User, 'programId', setNull, ['interestedUsers', 'program']);
has(Program, Project, 'programId', setNull);
has(Course, Module, 'courseId');
has(Module, Lesson, 'moduleId');
has(Course, Assignment, 'courseId');
has(Lesson, Assignment, 'lessonId', setNull);
Course.belongsToMany(User, { through: CourseMentor, as: 'mentors', foreignKey: 'courseId', otherKey: 'userId' });
User.belongsToMany(Course, { through: CourseMentor, as: 'mentorCourses', foreignKey: 'userId', otherKey: 'courseId' });

// O'quvchi faoliyati
has(User, Enrollment, 'userId');
has(Course, Enrollment, 'courseId');
has(User, LessonProgress, 'userId');
has(Lesson, LessonProgress, 'lessonId');
has(User, Submission, 'userId');
has(Assignment, Submission, 'assignmentId');
has(User, Submission, 'reviewerId', setNull, ['reviewedSubmissions', 'reviewer']);
has(User, Project, 'ownerId', cascade, ['projects', 'owner']);

// Tadbirlar va klub
has(Event, EventRegistration, 'eventId');
has(User, EventRegistration, 'userId');
has(User, Event, 'createdById', setNull, ['createdEvents', 'createdBy']);
has(School, Event, 'schoolId', setNull);
has(ClubMeeting, Attendance, 'meetingId');
has(User, Attendance, 'userId');
has(User, MonthlyReport, 'submittedById', setNull, ['monthlyReports', 'submittedBy']);

// Aloqa va xavfsizlik
has(User, Message, 'studentId', cascade, ['threadMessages', 'student']);
has(User, Message, 'senderId', setNull, ['sentMessages', 'sender']);
has(User, Notification, 'userId');
has(User, AuditLog, 'userId', setNull);
has(User, LoginHistory, 'userId');
has(User, Otp, 'userId');
has(User, TelegramSession, 'userId');
has(User, RefreshToken, 'userId');

module.exports = { sequelize, ...m };
