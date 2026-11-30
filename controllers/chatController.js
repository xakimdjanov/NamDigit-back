const { Op } = require('sequelize');
const { Message, User, School } = require('../models');
const { httpError } = require('../utils/http');
const { emitMessage } = require('../socket');

const SENDER = { model: User, as: 'sender', attributes: ['id', 'fullName', 'role'] };

// Xodim qaysi o'quvchilar bilan yozisha oladi
const studentScope = (req) => {
  if (req.user.role === 'coordinator') {
    return {
      role: 'student',
      ...(req.user.schoolId ? { [Op.or]: [{ schoolId: req.user.schoolId }, { schoolId: null }] } : {}),
    };
  }
  return { role: 'student' };
};

const findStudent = async (req, id) => {
  const student = await User.findOne({ where: { id, ...studentScope(req) }, include: { model: School, attributes: ['id', 'number', 'name'] } });
  if (!student) throw httpError(404, 'O‘quvchi topilmadi');
  return student;
};

// GET /api/chat/threads — xodim uchun suhbatlar ro'yxati (faol suhbatlar + barcha o'quvchilar)
exports.threads = async (req, res) => {
  const [messages, allStudents] = await Promise.all([
    Message.findAll({
      include: [{
        model: User, as: 'student', attributes: ['id', 'firstName', 'lastName', 'grade', 'schoolId', 'avatar', 'status'], where: studentScope(req),
        include: { model: School, attributes: ['id', 'number', 'name'] },
      }],
      order: [['createdAt', 'DESC']],
      limit: 5000,
    }),
    User.findAll({
      where: studentScope(req),
      attributes: ['id', 'firstName', 'lastName', 'grade', 'schoolId', 'avatar', 'status'],
      include: { model: School, attributes: ['id', 'number', 'name'] },
      order: [['firstName', 'ASC'], ['lastName', 'ASC']],
      limit: 200,
    }),
  ]);

  const threadMap = new Map();
  for (const m of messages) {
    if (!threadMap.has(m.studentId)) {
      threadMap.set(m.studentId, { student: m.student, last: m, unread: 0 });
    }
    if (m.senderId === m.studentId && !m.isRead) {
      threadMap.get(m.studentId).unread += 1;
    }
  }

  const formatStudent = (s) => {
    const raw = typeof s.toJSON === 'function' ? s.toJSON() : s;
    return {
      ...raw,
      fullName: `${raw.firstName || ''} ${raw.lastName || ''}`.trim() || 'O‘quvchi',
    };
  };

  const activeThreads = [...threadMap.values()].map((t) => ({
    student: formatStudent(t.student),
    unread: t.unread,
    hasHistory: true,
    lastMessage: {
      text: t.last.text || (t.last.fileKind === 'image' ? '📷 Rasm' : t.last.fileUrl ? '📎 Fayl' : ''),
      createdAt: t.last.createdAt,
      senderId: t.last.senderId,
      fileUrl: t.last.fileUrl,
      fileKind: t.last.fileKind,
      fileName: t.last.fileName,
    },
  }));

  const otherStudents = allStudents
    .filter((s) => !threadMap.has(s.id))
    .map((s) => ({
      student: formatStudent(s),
      unread: 0,
      hasHistory: false,
      lastMessage: null,
    }));

  res.json([...activeThreads, ...otherStudents]);
};

// GET /api/chat/students?q= — o'quvchilarni qidirish
exports.students = async (req, res) => {
  const where = { ...studentScope(req) };
  if (req.query.q) {
    const q = req.query.q.trim();
    where[Op.or] = [
      { firstName: { [Op.iLike]: `%${q}%` } },
      { lastName: { [Op.iLike]: `%${q}%` } },
      { email: { [Op.iLike]: `%${q}%` } },
      { phone: { [Op.iLike]: `%${q}%` } },
    ];
  }
  const students = await User.findAll({
    where,
    attributes: ['id', 'firstName', 'lastName', 'grade', 'schoolId', 'avatar', 'status'],
    include: { model: School, attributes: ['id', 'number', 'name'] },
    order: [['firstName', 'ASC'], ['lastName', 'ASC']],
    limit: 50,
  });
  res.json(students);
};

// GET /api/chat/messages/:studentId — xodim suhbatni ochadi
exports.messages = async (req, res) => {
  const student = await findStudent(req, req.params.studentId);
  await Message.update({ isRead: true }, { where: { studentId: student.id, senderId: student.id, isRead: false } });
  const messages = await Message.findAll({ where: { studentId: student.id }, include: SENDER, order: [['createdAt', 'ASC']] });
  res.json({ student, messages });
};

// GET /api/chat/my — o'quvchi o'z maktab supporti bilan suhbati
exports.my = async (req, res) => {
  const id = req.user.id;
  await Message.update({ isRead: true }, { where: { studentId: id, senderId: { [Op.ne]: id }, isRead: false } });
  const [messages, supports] = await Promise.all([
    Message.findAll({ where: { studentId: id }, include: SENDER, order: [['createdAt', 'ASC']] }),
    User.findAll({ where: { schoolId: req.user.schoolId, role: 'coordinator', status: 'active' }, attributes: ['id', 'fullName', 'position'] }),
  ]);
  res.json({ messages, supports });
};

// POST /api/chat/send { text, studentId?, fileUrl?, fileKind?, fileName? }
exports.send = async (req, res) => {
  const text = String(req.body.text || '').trim();
  const fileUrl = req.body.fileUrl ? String(req.body.fileUrl).trim() : null;
  const fileKind = req.body.fileKind ? String(req.body.fileKind).trim() : (fileUrl ? 'file' : null);
  const fileName = req.body.fileName ? String(req.body.fileName).trim() : null;

  if (!text && !fileUrl) throw httpError(400, 'Xabar yoki fayl yuborilishi kerak');
  if (text.length > 4000) throw httpError(400, 'Xabar juda uzun');

  let student = req.user;
  if (req.user.role !== 'student') student = await findStudent(req, req.body.studentId);

  const msg = await Message.create({
    studentId: student.id,
    senderId: req.user.id,
    text: text || null,
    fileUrl,
    fileKind,
    fileName,
  });
  const full = await Message.findByPk(msg.id, { include: SENDER });
  emitMessage(full.toJSON(), student.schoolId);
  res.status(201).json(full);
};

// PUT /api/chat/read/:studentId? — ochiq suhbatdagi xabarlarni o'qilgan deb belgilash
exports.read = async (req, res) => {
  if (req.user.role === 'student') {
    await Message.update({ isRead: true }, { where: { studentId: req.user.id, senderId: { [Op.ne]: req.user.id }, isRead: false } });
  } else {
    const student = await findStudent(req, req.params.studentId);
    await Message.update({ isRead: true }, { where: { studentId: student.id, senderId: student.id, isRead: false } });
  }
  res.json({ ok: true });
};

// GET /api/chat/unread — o'qilmagan xabarlar soni
exports.unread = async (req, res) => {
  if (req.user.role === 'student') {
    return res.json({ count: await Message.count({ where: { studentId: req.user.id, senderId: { [Op.ne]: req.user.id }, isRead: false } }) });
  }
  const count = await Message.count({
    where: { isRead: false, senderId: { [Op.col]: 'Message.studentId' } },
    include: { model: User, as: 'student', attributes: [], where: studentScope(req) },
  });
  res.json({ count });
};
