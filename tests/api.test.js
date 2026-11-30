// EduMind API testlari: node --test tests/  (alohida edumind_test bazasida)
process.env.DB_NAME = process.env.TEST_DB_NAME || 'edumind_test';
require('dotenv').config({ quiet: true });
process.env.DB_NAME = process.env.TEST_DB_NAME || 'edumind_test';
process.env.BREVO_API_KEY = '';
process.env.TELEGRAM_BOT_TOKEN = '';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const models = require('../models');
const { createApp } = require('../app');
const seed = require('../seed');

const { sequelize, Otp, User } = models;
const app = createApp();
const api = () => request(app);
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const S = {}; // umumiy holat

const lastCode = async (userId, purpose = 'verify') => (await Otp.findOne({ where: { userId, purpose }, order: [['createdAt', 'DESC']] })).code;
const login = async (loginName, password, appName = 'site') => api().post('/api/v1/auth/login').send({ login: loginName, password, app: appName });

// Ro'yxatdan o'tish → email kod → tasdiqlash
const registerAndVerify = async (body) => {
  const r = await api().post('/api/v1/auth/register').send(body);
  assert.equal(r.status, 201, JSON.stringify(r.body));
  const user = await User.findOne({ where: { email: body.email } });
  const v = await api().post('/api/v1/auth/verify/email').set(auth(r.body.verifyToken)).send({ code: await lastCode(user.id) });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  return { user, result: v.body };
};

const student = (n, schoolId, extra = {}) => ({
  role: 'student', firstName: `Talaba${n}`, lastName: 'Testov', email: `s${n}@test.uz`, phone: `+99890000000${n}`,
  password: 'parol1234', birthDate: '2011-05-05', grade: 9, level: 'beginner', programId: 1, schoolId,
  parentName: 'Ota Testov', parentPhone: '+998911111111', parentConsent: true, ...extra,
});

before(async () => {
  await sequelize.sync({ force: true });
  await seed();
  const r = await login(process.env.SUPERADMIN_EMAIL, process.env.SUPERADMIN_PASSWORD, 'admin');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  S.admin = r.body.token;
});

after(() => sequelize.close());

test('parol javoblarda hech qachon chiqmaydi', async () => {
  const me = await api().get('/api/v1/auth/me').set(auth(S.admin));
  assert.equal(me.status, 200);
  assert.equal(me.body.password, undefined);
  const list = await api().get('/api/v1/users').set(auth(S.admin));
  assert.ok(list.body.items.every((u) => u.password === undefined));
});

test('koordinator: maktab bilan ro‘yxat → moderatsiya → admin tasdiqlaydi', async () => {
  for (const [n, num] of [[1, 7], [2, 8]]) {
    const { user, result } = await registerAndVerify({
      role: 'coordinator', firstName: `Koord${n}`, lastName: 'Testov', email: `c${n}@test.uz`, phone: `+99893000000${n}`,
      password: 'parol1234', position: 'Informatika o‘qituvchisi', school: { number: num, name: `${num}-maktab`, address: 'Namangan' },
    });
    assert.equal(result.step, 'pending');
    const denied = await login(`c${n}@test.uz`, 'parol1234', 'admin');
    assert.equal(denied.status, 403);
    const apps = await api().get('/api/v1/users/applications').set(auth(S.admin));
    assert.ok(apps.body.some((a) => a.id === user.id));
    assert.equal((await api().put(`/api/v1/users/${user.id}/approve`).set(auth(S.admin))).status, 200);
    const ok = await login(`c${n}@test.uz`, 'parol1234', 'admin');
    assert.equal(ok.status, 200);
    S[`coord${n}`] = ok.body.token;
    S[`school${n}`] = user.schoolId;
  }
  const schools = await api().get('/api/v1/schools/public');
  assert.equal(schools.body.length, 2);
});

test('o‘quvchi: 18 yoshgacha ota-ona roziligi talab qilinadi', async () => {
  const r = await api().post('/api/v1/auth/register').send(student(9, S.school1, { parentConsent: false }));
  assert.equal(r.status, 400);
});

test('o‘quvchi: ro‘yxat → tasdiqlash → avtomatik kirish; xodim panelga kira olmaydi', async () => {
  const a = await registerAndVerify(student(1, S.school1));
  assert.equal(a.result.step, 'done');
  S.student1 = a.result.token;
  S.student1Id = a.user.id;
  S.refresh1 = a.result.refreshToken;
  const b = await registerAndVerify(student(2, S.school2));
  S.student2 = b.result.token;
  S.student2Id = b.user.id;
  const wrong = await login('s1@test.uz', 'parol1234', 'admin');
  assert.equal(wrong.status, 403);
  assert.equal(wrong.body.step, 'wrong-app');
});

test('ma’lumotlar izolyatsiyasi: koordinator boshqa maktab o‘quvchisini ko‘ra olmaydi', async () => {
  const own = await api().get(`/api/v1/users/${S.student1Id}`).set(auth(S.coord1));
  assert.equal(own.status, 200);
  const other = await api().get(`/api/v1/users/${S.student2Id}`).set(auth(S.coord1));
  assert.equal(other.status, 404);
  const list = await api().get('/api/v1/users?schoolId=' + S.school2).set(auth(S.coord1));
  assert.ok(list.body.items.every((u) => u.schoolId === S.school1));
  const chat = await api().get(`/api/v1/chat/messages/${S.student2Id}`).set(auth(S.coord1));
  assert.equal(chat.status, 404);
  const club = await api().put(`/api/v1/users/${S.student2Id}/club`).set(auth(S.coord1)).send({ clubMember: true });
  assert.equal(club.status, 404);
});

test('RBAC: o‘quvchi va koordinator admin amallarini bajara olmaydi', async () => {
  assert.equal((await api().get('/api/v1/users').set(auth(S.student1))).status, 403);
  assert.equal((await api().post('/api/v1/courses').set(auth(S.coord1)).send({ title: 'x' })).status, 403);
  assert.equal((await api().get('/api/v1/audit').set(auth(S.coord1))).status, 403);
  assert.equal((await api().put('/api/v1/settings').set(auth(S.student1)).send({})).status, 403);
  assert.equal((await api().get('/api/v1/users')).status, 401);
});

test('refresh token rotatsiyasi va qayta ishlatishni aniqlash', async () => {
  const r1 = await api().post('/api/v1/auth/refresh').send({ refreshToken: S.refresh1 });
  assert.equal(r1.status, 200);
  assert.notEqual(r1.body.refreshToken, S.refresh1);
  const reuse = await api().post('/api/v1/auth/refresh').send({ refreshToken: S.refresh1 });
  assert.equal(reuse.status, 401);
  // Eski token qayta ishlatilgani uchun barcha sessiyalar bekor qilinadi
  const after = await api().post('/api/v1/auth/refresh').send({ refreshToken: r1.body.refreshToken });
  assert.equal(after.status, 401);
});

test('kurs → modul → dars → topshiriq; o‘quvchi yoziladi, test avtomatik baholanadi', async () => {
  const mentor = await api().post('/api/v1/users').set(auth(S.admin)).send({ firstName: 'Mentor', lastName: 'Testov', email: 'm@test.uz', password: 'parol1234', role: 'mentor', specialty: 'Python' });
  assert.equal(mentor.status, 201);
  S.mentor = (await login('m@test.uz', 'parol1234', 'admin')).body.token;

  const course = await api().post('/api/v1/courses').set(auth(S.admin)).send({ title: 'Python asoslari', programId: 1, level: 'beginner', status: 'enrollment_open' });
  assert.equal(course.status, 201);
  S.course = course.body.id;
  // Biriktirilmagan mentor kursni boshqara olmaydi
  assert.equal((await api().post('/api/v1/modules').set(auth(S.mentor)).send({ courseId: S.course, title: 'M1' })).status, 403);
  await api().put(`/api/v1/courses/${S.course}/mentors`).set(auth(S.admin)).send({ mentorIds: [mentor.body.id] });
  const mod = await api().post('/api/v1/modules').set(auth(S.mentor)).send({ courseId: S.course, title: '1-modul', order: 1 });
  assert.equal(mod.status, 201);
  const lesson = await api().post('/api/v1/lessons').set(auth(S.mentor)).send({ moduleId: mod.body.id, title: 'Kirish', content: 'Matn', videoUrl: 'https://youtu.be/x' });
  assert.equal(lesson.status, 201);
  S.lesson = lesson.body.id;

  // Yozilmagan o'quvchi darsni ko'ra olmaydi
  assert.equal((await api().get(`/api/v1/lessons/${S.lesson}`).set(auth(S.student1))).status, 403);
  assert.equal((await api().post(`/api/v1/courses/${S.course}/enroll`).set(auth(S.student1))).status, 201);
  assert.equal((await api().get(`/api/v1/lessons/${S.lesson}`).set(auth(S.student1))).status, 200);
  const done = await api().post(`/api/v1/lessons/${S.lesson}/complete`).set(auth(S.student1));
  assert.equal(done.body.progress.percent, 100);

  const testA = await api().post('/api/v1/assignments').set(auth(S.mentor)).send({
    courseId: S.course, title: 'Test', type: 'test', maxScore: 100,
    questions: [{ text: '2+2', options: ['3', '4'], correct: 1 }, { text: 'print?', options: ['chiqarish', 'kiritish'], correct: 0 }],
  });
  assert.equal(testA.status, 201);
  const view = await api().get(`/api/v1/assignments/${testA.body.id}`).set(auth(S.student1));
  assert.equal(view.body.questions[0].correct, undefined, 'to‘g‘ri javob o‘quvchiga ko‘rinmasligi kerak');
  const sub = await api().post(`/api/v1/assignments/${testA.body.id}/submit`).set(auth(S.student1)).send({ answers: [1, 1] });
  assert.equal(sub.body.result.score, 50);
  assert.equal(sub.body.submission.status, 'accepted');

  const task = await api().post('/api/v1/assignments').set(auth(S.mentor)).send({ courseId: S.course, title: 'Loyiha', type: 'task', submissionTypes: ['github', 'text'] });
  S.task = task.body.id;
  const bad = await api().post(`/api/v1/assignments/${S.task}/submit`).set(auth(S.student1)).send({ githubUrl: 'https://evil.com/x' });
  assert.equal(bad.status, 400);
  const good = await api().post(`/api/v1/assignments/${S.task}/submit`).set(auth(S.student1)).send({ githubUrl: 'https://github.com/a/b' });
  assert.equal(good.body.submission.status, 'submitted');
  S.submission = good.body.submission.id;
});

test('tekshirish: koordinator o‘z maktabi javobini qayta ishlashga qaytaradi, o‘quvchi xabar oladi', async () => {
  assert.equal((await api().put(`/api/v1/submissions/${S.submission}/review`).set(auth(S.coord2)).send({ action: 'accept', score: 90 })).status, 403);
  const rev = await api().put(`/api/v1/submissions/${S.submission}/review`).set(auth(S.coord1)).send({ action: 'revision', feedback: 'README qo‘shing' });
  assert.equal(rev.status, 200);
  assert.equal(rev.body.status, 'revision_required');
  const n = await api().get('/api/v1/notifications/unread').set(auth(S.student1));
  assert.ok(n.body.count >= 1);
  const again = await api().post(`/api/v1/assignments/${S.task}/submit`).set(auth(S.student1)).send({ githubUrl: 'https://github.com/a/b', text: 'README qo‘shildi' });
  assert.equal(again.body.submission.attempts, 2);
  const acc = await api().put(`/api/v1/submissions/${S.submission}/review`).set(auth(S.mentor)).send({ action: 'accept', score: 95 });
  assert.equal(acc.body.status, 'accepted');
});

test('chat: o‘quvchi ↔ o‘z maktabi supporti', async () => {
  assert.equal((await api().post('/api/v1/chat/send').set(auth(S.student1)).send({ text: 'Salom' })).status, 201);
  const threads = await api().get('/api/v1/chat/threads').set(auth(S.coord1));
  assert.equal(threads.body[0].unread, 1);
  assert.equal((await api().get('/api/v1/chat/threads').set(auth(S.coord2))).body.length, 0);
  assert.equal((await api().post('/api/v1/chat/send').set(auth(S.coord1)).send({ studentId: S.student1Id, text: 'Va alaykum' })).status, 201);
  const my = await api().get('/api/v1/chat/my').set(auth(S.student1));
  assert.equal(my.body.messages.length, 2);
});

test('loyiha: o‘quvchi yuboradi → admin tasdiqlaydi → public sahifada', async () => {
  const p = await api().post('/api/v1/projects').set(auth(S.student1)).send({ title: 'Maktab boti', summary: 'Telegram bot', technologies: ['Python'] });
  assert.equal((await api().post(`/api/v1/projects/${p.body.id}/submit`).set(auth(S.student1))).status, 200);
  assert.equal((await api().get('/api/v1/projects/public')).body.length, 0);
  assert.equal((await api().put(`/api/v1/projects/${p.body.id}/moderate`).set(auth(S.admin)).send({ status: 'approved' })).status, 200);
  assert.equal((await api().get('/api/v1/projects/public')).body.length, 1);
});

test('IT klub: uchrashuv va davomat, oylik hisobot', async () => {
  await api().put(`/api/v1/users/${S.student1Id}/club`).set(auth(S.coord1)).send({ isLeader: true });
  const m = await api().post('/api/v1/club/meetings').set(auth(S.coord1)).send({ title: '1-uchrashuv', date: new Date().toISOString() });
  assert.equal(m.status, 201);
  const att = await api().put(`/api/v1/club/meetings/${m.body.id}/attendance`).set(auth(S.coord1)).send({ marks: [{ userId: S.student1Id, present: true }, { userId: S.student2Id, present: true }] });
  assert.equal(att.body.saved, 1, 'boshqa maktab o‘quvchisi belgilanmasligi kerak');
  const rep = await api().post('/api/v1/club/reports').set(auth(S.coord1)).send({ month: new Date().toISOString().slice(0, 7), summary: 'Yaxshi oy' });
  assert.equal(rep.status, 201);
  assert.equal(rep.body.stats.clubMembers, 1);
});

test('statistika, hisobotlar, audit va Swagger', async () => {
  const d = await api().get('/api/v1/stats/dashboard').set(auth(S.admin));
  assert.equal(d.body.cards.students, 2);
  assert.equal(d.body.cards.schools, 2);
  assert.equal((await api().get('/api/v1/stats/dashboard').set(auth(S.coord1))).body.cards.students, 1);
  assert.equal((await api().get('/api/v1/reports/schools').set(auth(S.admin))).body.length, 2);
  assert.equal((await api().get('/api/v1/reports/students').set(auth(S.coord1))).body.length, 1);
  const audit = await api().get('/api/v1/audit').set(auth(S.admin));
  assert.ok(audit.body.total > 5);
  assert.equal((await api().get('/api/v1/public/home')).status, 200);
  assert.ok(Object.keys((await api().get('/api/docs.json')).body.paths).length > 80);
});

test('parolni tiklash: email kod → yangi parol → eski sessiyalar bekor', async () => {
  const f = await api().post('/api/v1/auth/forgot').send({ login: 's2@test.uz' });
  assert.equal(f.status, 200);
  const code = await lastCode(S.student2Id, 'reset');
  assert.equal((await api().post('/api/v1/auth/reset').send({ login: 's2@test.uz', code, password: 'yangiParol99' })).status, 200);
  assert.equal((await login('s2@test.uz', 'parol1234')).status, 400);
  assert.equal((await login('s2@test.uz', 'yangiParol99')).status, 200);
});

test('5 ta noto‘g‘ri urinishdan keyin hisob vaqtincha bloklanadi', async () => {
  for (let i = 0; i < 5; i += 1) await login('s1@test.uz', 'xato');
  const r = await login('s1@test.uz', 'parol1234');
  assert.equal(r.status, 429);
});
