const { Op } = require('sequelize');
const { User, School, Course, Project, Event, News, Program } = require('../models');

// GET /public/home — bosh sahifa uchun barcha ma'lumotlar bitta so'rovda
exports.home = async (req, res) => {
  const [schools, activeClubs, students, courses, projects, mentorsCount, programs, events, news, mentors, featured] = await Promise.all([
    School.count({ where: { status: 'active' } }),
    School.count({ where: { status: 'active', clubStatus: 'active' } }),
    User.count({ where: { role: 'student', status: 'active' } }),
    Course.count({ where: { status: Course.VISIBLE } }),
    Project.count({ where: { status: 'approved' } }),
    User.count({ where: { role: 'mentor', status: 'active' } }),
    Program.findAll({ order: [['order', 'ASC']] }),
    Event.findAll({ where: { status: 'upcoming', startsAt: { [Op.gte]: new Date(Date.now() - 864e5) } }, order: [['startsAt', 'ASC']], limit: 3 }),
    News.findAll({ where: { isPublished: true }, order: [['publishedAt', 'DESC']], limit: 3 }),
    User.findAll({ where: { role: 'mentor', status: 'active' }, attributes: ['id', 'fullName', 'specialty', 'experience', 'avatar'], limit: 8, order: [['createdAt', 'ASC']] }),
    Project.findAll({ where: { status: 'approved' }, include: [{ model: School, attributes: ['number'] }, { model: Program, attributes: ['name', 'color'] }], order: [['updatedAt', 'DESC']], limit: 6 }),
  ]);
  res.json({
    stats: { schools, activeClubs, students, courses, projects, mentors: mentorsCount },
    targets: { coverage: '100%', students: '5 000+', projects: '100+', graduates: '1 000+', festivals: 1 },
    programs, events, news, mentors, projects: featured,
  });
};
