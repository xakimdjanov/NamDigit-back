const { Program, Course, User, Project } = require('../models');
const crud = require('../utils/crud');
const audit = require('../utils/audit');
const { httpError } = require('../utils/http');

const base = crud(Program, { name: 'Yo‘nalish', fields: ['slug', 'name', 'short', 'description', 'icon', 'color', 'order'], order: [['order', 'ASC'], ['id', 'ASC']] });

exports.create = base.create;
exports.update = base.update;
exports.remove = async (req, res) => {
  const p = await Program.findByPk(req.params.id);
  if (!p) throw httpError(404, 'Yo‘nalish topilmadi');
  await Promise.all([
    Course.update({ programId: null }, { where: { programId: p.id } }).catch(() => {}),
    User.update({ programId: null }, { where: { programId: p.id } }).catch(() => {}),
    Project.update({ programId: null }, { where: { programId: p.id } }).catch(() => {}),
  ]);
  await p.destroy();
  audit(req, 'delete', 'Program', p.id, { name: p.name });
  res.json({ message: 'O‘chirildi' });
};

// GET /programs — kurslar soni bilan
exports.list = async (req, res) => {
  const programs = await Program.findAll({ order: [['order', 'ASC'], ['id', 'ASC']], include: { model: Course, attributes: ['id', 'status'] } });
  res.json(programs.map((p) => {
    const { Courses, ...rest } = p.toJSON();
    return { ...rest, courses: Courses.filter((c) => Course.VISIBLE.includes(c.status)).length };
  }));
};

// GET /programs/:slug — yo'nalish sahifasi
exports.getOne = async (req, res) => {
  const program = await Program.findOne({
    where: /^\d+$/.test(req.params.slug) ? { id: req.params.slug } : { slug: req.params.slug },
    include: { model: Course, where: { status: Course.VISIBLE }, required: false },
  });
  if (!program) throw httpError(404, 'Yo‘nalish topilmadi');
  res.json(program);
};
