const crypto = require('crypto');
const { Op } = require('sequelize');
const { User, School, Program, TelegramSession, LoginHistory } = require('../models');
const { httpError, normEmail, normPhone, EMAIL_RE } = require('../utils/http');
const tokens = require('../utils/token');
const otp = require('../utils/otp');
const mail = require('../utils/mail');
const settings = require('../utils/settings');
const notify = require('../utils/notify');
const audit = require('../utils/audit');
const parseDevice = require('../utils/device');
const { logLogin } = require('../utils/history');
const bot = require('../bot/bot');
const pick = require('../utils/pick');

const PROFILE_INCLUDE = [School, { model: Program, as: 'program', attributes: ['id', 'name', 'slug', 'color', 'icon'] }];
const withProfile = (id) => User.findByPk(id, { include: PROFILE_INCLUDE });

// Access + refresh token juftligi
const session = async (user, req) => ({
  token: tokens.signToken(user),
  refreshToken: await tokens.issueRefresh(user, parseDevice(req?.headers?.['user-agent'])),
  user: await withProfile(user.id),
});

const sendVerifyCode = async (user) => mail.sendCode(user.email, await otp.issue(user.id, 'verify'), 'verify');

// Tasdiqlash bosqichi: admin tanlagan usul (email kod yoki Telegram bot)
const verifyPayload = async (user) => {
  let method = await settings.verificationMethod();
  if (method === 'email' && !user.email) method = 'telegram';
  if (method === 'email') await sendVerifyCode(user).catch((e) => { if (e.status !== 429) throw e; });
  return { step: 'verify', method, verifyToken: tokens.signVerifyToken(user), email: user.email, phone: user.phone };
};

// Tasdiqlangandan keyingi holat
const finalize = async (user, req) => {
  if (user.status === 'pending') {
    const school = await School.findByPk(user.schoolId);
    if (user.role === 'coordinator') {
      const admins = await User.findAll({ where: { role: 'superadmin' } });
      admins.forEach((a) => a.email && mail.sendNewApplication(a.email, user, school).catch(() => {}));
      await notify(admins.map((a) => a.id), { type: 'application', title: 'Yangi koordinator arizasi', body: `${user.fullName} — ${school.number}-maktab`, link: '/applications' });
    } else {
      const coords = await User.findAll({ where: { role: 'coordinator', schoolId: user.schoolId, status: 'active' }, attributes: ['id'] });
      await notify(coords.map((c) => c.id), { type: 'student', title: 'Yangi o‘quvchi tasdiqlashni kutmoqda', body: user.fullName, link: '/students' });
    }
    return { step: 'pending', role: user.role };
  }
  if (user.status !== 'active') throw httpError(403, 'Hisobingiz faol emas');
  return { step: 'done', ...(await session(user, req)) };
};

const findByLogin = (login, scope) => {
  const v = String(login || '').trim();
  if (!v) return null;
  const M = scope ? User.scope(scope) : User;
  return M.findOne({ where: v.includes('@') ? { email: normEmail(v) } : { phone: normPhone(v) } });
};

const age = (birth) => {
  const b = new Date(birth);
  const now = new Date();
  return now.getFullYear() - b.getFullYear() - (now < new Date(now.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
};

// POST /api/v1/auth/register
exports.register = async (req, res) => {
  const b = req.body;
  const role = b.role === 'coordinator' ? 'coordinator' : 'student';
  const method = await settings.verificationMethod();
  const email = normEmail(b.email) || null;
  const phone = normPhone(b.phone);
  const firstName = String(b.firstName || '').trim();
  const lastName = String(b.lastName || '').trim();
  const password = String(b.password || '');

  if (firstName.length < 2) throw httpError(400, 'Ismingizni kiriting');
  if (lastName.length < 2) throw httpError(400, 'Familiyangizni kiriting');
  if (email && !EMAIL_RE.test(email)) throw httpError(400, 'Email noto‘g‘ri kiritilgan');
  if (!email && (method === 'email' || role === 'coordinator')) throw httpError(400, 'Email kiritilishi shart');
  if (!/^\+998\d{9}$/.test(phone)) throw httpError(400, 'Telefon raqam noto‘g‘ri: +998 XX XXX XX XX');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    throw httpError(400, 'Parol kamida 8 ta belgi, harf va raqamdan iborat bo‘lsin');

  const data = { firstName, lastName, email, phone, password, role, rejectReason: null, isVerified: false, emailVerified: false, phoneVerified: false };

  if (role === 'student') {
    const grade = parseInt(b.grade, 10);
    if (!b.birthDate || Number.isNaN(Date.parse(b.birthDate))) throw httpError(400, 'Tug‘ilgan sanangizni kiriting');
    const years = age(b.birthDate);
    if (years < 5 || years > 25) throw httpError(400, 'Tug‘ilgan sana noto‘g‘ri');
    if (!(grade >= 1 && grade <= 11)) throw httpError(400, 'Sinfingizni tanlang');
    if (!['beginner', 'intermediate', 'advanced'].includes(b.level)) throw httpError(400, 'Boshlang‘ich bilim darajangizni tanlang');
    if (!(await Program.findByPk(parseInt(b.programId, 10) || 0))) throw httpError(400, 'Qiziqish yo‘nalishini tanlang');
    if (years < 18) {
      if (!String(b.parentName || '').trim() || !/^\+998\d{9}$/.test(normPhone(b.parentPhone)))
        throw httpError(400, 'Ota-ona (qonuniy vakil) ismi va telefon raqamini kiriting');
      if (!b.parentConsent) throw httpError(400, 'Ota-ona (qonuniy vakil) roziligi talab qilinadi');
    }
    Object.assign(data, {
      birthDate: b.birthDate, grade, level: b.level, programId: parseInt(b.programId, 10),
      parentName: years < 18 ? String(b.parentName).trim() : null,
      parentPhone: years < 18 ? normPhone(b.parentPhone) : null,
      parentConsent: years < 18 ? true : false,
      status: (await settings.get('studentApproval')) ? 'pending' : 'active',
    });
  } else {
    data.position = String(b.position || '').trim();
    if (!data.position) throw httpError(400, 'Lavozimingizni kiriting');
    data.status = 'pending';
  }

  // Avval tugallanmagan ro'yxatdan o'tishni qayta yozishga ruxsat
  const existing = email ? await User.findOne({ where: { email } }) : await User.findOne({ where: { phone } });
  if (existing && (existing.role !== role || (existing.isVerified && existing.status !== 'rejected')))
    throw httpError(409, `Bu ${email ? 'email' : 'telefon raqam'} bilan ro‘yxatdan o‘tilgan. Kirish sahifasidan foydalaning`);

  const phoneOwner = await User.findOne({ where: { phone, ...(existing && { id: { [Op.ne]: existing.id } }) } });
  if (phoneOwner) {
    if (phoneOwner.phoneVerified || phoneOwner.isVerified) throw httpError(409, 'Bu telefon raqam bilan ro‘yxatdan o‘tilgan');
    await phoneOwner.update({ phone: null });
  }

  let school;
  if (role === 'student') {
    school = await School.findOne({ where: { id: parseInt(b.schoolId, 10) || 0, status: 'active' } });
    if (!school) throw httpError(400, 'Maktabingizni ro‘yxatdan tanlang');
  } else {
    const number = parseInt(b.school?.number, 10);
    const name = String(b.school?.name || '').trim();
    const address = String(b.school?.address || '').trim() || null;
    if (!(number > 0 && number < 10000)) throw httpError(400, 'Maktab raqamini kiriting');
    school = await School.findOne({ where: { number } });
    if (!school) school = await School.create({ number, name: name || `${number}-maktab`, address, status: 'pending' });
    else if (school.status === 'rejected') await school.update({ name: name || school.name, address: address || school.address, status: 'pending' });
  }
  data.schoolId = school.id;

  const user = existing ? await existing.update(data) : await User.create(data);

  if (role === 'coordinator' || data.status === 'pending') {
    bot.notifyModeration({
      title: role === 'coordinator' ? 'Yangi koordinator arizasi (Web orqali)' : 'Yangi o‘quvchi arizasi (Web orqali)',
      user: { ...user.toJSON(), fullName: `${firstName} ${lastName}`, School: school },
      phone,
    });
  }

  res.status(201).json(await verifyPayload(user));
};

// GET /api/v1/auth/verify
exports.verifyInfo = async (req, res) =>
  res.json({ method: await settings.verificationMethod(), email: req.user.email, phone: req.user.phone, isVerified: req.user.isVerified });

// POST /api/v1/auth/verify/resend
exports.resendCode = async (req, res) => {
  if (!req.user.email) throw httpError(400, 'Email kiritilmagan');
  await sendVerifyCode(req.user);
  res.json({ message: 'Yangi kod emailingizga yuborildi' });
};

// POST /api/v1/auth/verify/email { code }
exports.verifyEmail = async (req, res) => {
  if (!req.user.isVerified) {
    await otp.check(req.user.id, 'verify', req.body.code);
    await req.user.update({ isVerified: true, emailVerified: true });
  }
  res.json(await finalize(req.user, req));
};

const createTgSession = async (user, purpose) => {
  const username = bot.getBotUsername();
  if (!username) throw httpError(503, 'Telegram bot hozircha ulanmagan');
  const token = crypto.randomBytes(16).toString('hex');
  await TelegramSession.create({ token, purpose, userId: user.id, expiresAt: new Date(Date.now() + 15 * 60_000) });
  return { token, link: `https://t.me/${username}?start=${token}` };
};

exports.verifyTelegram = async (req, res) => res.json(await createTgSession(req.user, 'verify'));
exports.linkTelegram = async (req, res) => res.json(await createTgSession(req.user, 'link'));

// GET /api/v1/auth/telegram/status/:token
exports.telegramStatus = async (req, res) => {
  const s = await TelegramSession.findOne({ where: { token: req.params.token } });
  if (!s || s.expiresAt < new Date() || s.status === 'used') return res.json({ status: 'expired' });
  if (s.status === 'pending') return res.json({ status: 'pending' });

  await s.update({ status: 'used' });
  if (s.purpose === 'link') return res.json({ status: 'confirmed', user: await withProfile(s.userId) });
  res.json({ status: 'confirmed', ...(await finalize(await User.findByPk(s.userId), req)) });
};

// POST /api/v1/auth/login { login, password, app: site|admin }
exports.login = async (req, res) => {
  const app = req.body.app === 'admin' ? 'admin' : 'site';
  const user = await findByLogin(req.body.login, 'withPassword');

  if (user?.lockedUntil && user.lockedUntil > new Date()) {
    const min = Math.ceil((user.lockedUntil - Date.now()) / 60_000);
    throw httpError(429, `Ko‘p marta noto‘g‘ri urinish. ${min} daqiqadan so‘ng qayta urinib ko‘ring`);
  }
  if (!user || !(await user.checkPassword(req.body.password))) {
    if (user) {
      const failed = user.failedLogins + 1;
      await user.update(failed >= 5 ? { failedLogins: 0, lockedUntil: new Date(Date.now() + 15 * 60_000) } : { failedLogins: failed });
      await logLogin(user, app, false, req);
    }
    throw httpError(400, 'Login yoki parol noto‘g‘ri');
  }

  if (!user.isVerified) throw httpError(403, 'Hisobingiz hali tasdiqlanmagan', await verifyPayload(user));
  if (user.status === 'pending')
    throw httpError(403, user.role === 'coordinator' ? 'Arizangiz moderatsiyada. Admin tasdiqlagach kirishingiz mumkin' : 'Hisobingiz maktab koordinatori tasdig‘ini kutmoqda', { step: 'pending', role: user.role });
  if (user.status === 'rejected') throw httpError(403, 'Arizangiz rad etilgan', { step: 'rejected', reason: user.rejectReason });
  if (user.status === 'blocked') throw httpError(403, 'Hisobingiz bloklangan. Administrator bilan bog‘laning');

  const staff = User.STAFF.includes(user.role);
  if (app === 'admin' && !staff)
    throw httpError(403, 'Bu panel xodimlar uchun. O‘quvchilar saytdan kiradi', { step: 'wrong-app', url: process.env.SITE_URL });
  if (app === 'site' && staff)
    throw httpError(403, 'Siz boshqaruv paneli orqali kirasiz', { step: 'wrong-app', url: process.env.ADMIN_URL });

  await user.update({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() });
  await logLogin(user, app, true, req);
  res.json({ step: 'done', ...(await session(user, req)) });
};

// POST /api/v1/auth/refresh { refreshToken } — token rotation
exports.refresh = async (req, res) => {
  const row = await tokens.rotateRefresh(req.body.refreshToken);
  if (!row) throw httpError(401, 'Sessiya tugagan, qaytadan kiring');
  const user = await User.findByPk(row.userId);
  if (!user || user.status !== 'active') throw httpError(401, 'Hisob faol emas');
  res.json(await session(user, req));
};

// POST /api/v1/auth/logout { refreshToken }
exports.logout = async (req, res) => {
  await tokens.revokeRefresh(req.body.refreshToken);
  res.json({ ok: true });
};

// POST /api/v1/auth/forgot { login }
exports.forgot = async (req, res) => {
  const user = await findByLogin(req.body.login);
  const channels = [];
  if (user) {
    const code = await otp.issue(user.id, 'reset');
    if (user.email) {
      try { await mail.sendCode(user.email, code, 'reset'); channels.push('email'); } catch { /* telegram orqali */ }
    }
    if (bot.notify(user.telegramId, `🔑 Parolni tiklash kodi: ${code}\n\nKod 10 daqiqa amal qiladi. Uni hech kimga bermang!`)) channels.push('telegram');
    if (!channels.length) throw httpError(502, 'Kodni yuborib bo‘lmadi, administrator bilan bog‘laning');
  }
  res.json({ message: 'Tiklash kodi yuborildi', channels: channels.length ? channels : ['email'] });
};

// POST /api/v1/auth/reset { login, code, password }
exports.reset = async (req, res) => {
  const user = await findByLogin(req.body.login);
  if (!user) throw httpError(400, 'Kod noto‘g‘ri');
  const password = String(req.body.password || '');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password))
    throw httpError(400, 'Parol kamida 8 ta belgi, harf va raqamdan iborat bo‘lsin');
  await otp.check(user.id, 'reset', req.body.code);
  await user.update({ password, failedLogins: 0, lockedUntil: null });
  await tokens.revokeAll(user.id);
  audit(Object.assign(Object.create(req), { user }), 'password_reset', 'User', user.id);
  res.json({ message: 'Parol yangilandi. Endi yangi parol bilan kiring' });
};

exports.me = async (req, res) => res.json(await withProfile(req.user.id));

// PUT /api/v1/auth/me
exports.updateMe = async (req, res) => {
  const byRole = {
    student: ['firstName', 'lastName', 'programId', 'level', 'grade', 'parentName', 'parentPhone'],
    coordinator: ['firstName', 'lastName', 'position'],
    mentor: ['firstName', 'lastName', 'specialty', 'experience', 'bio', 'avatar'],
    superadmin: ['firstName', 'lastName', 'avatar'],
  };
  const data = pick(req.body, byRole[req.user.role]);
  if (data.parentPhone) data.parentPhone = normPhone(data.parentPhone);
  await req.user.update(data);
  res.json(await withProfile(req.user.id));
};

// PUT /api/v1/auth/password { currentPassword, newPassword } — boshqa sessiyalar yopiladi
exports.changePassword = async (req, res) => {
  const user = await User.scope('withPassword').findByPk(req.user.id);
  if (!(await user.checkPassword(req.body.currentPassword))) throw httpError(400, 'Joriy parol noto‘g‘ri');
  const pw = String(req.body.newPassword || '');
  if (pw.length < 8 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw)) throw httpError(400, 'Parol kamida 8 ta belgi, harf va raqamdan iborat bo‘lsin');
  await user.update({ password: pw });
  await tokens.revokeAll(user.id);
  audit(req, 'password_change', 'User', user.id);
  res.json({ message: 'Parol o‘zgartirildi', ...(await session(user, req)) });
};

// GET /api/v1/auth/history
exports.myHistory = async (req, res) =>
  res.json(await LoginHistory.findAll({ where: { userId: req.user.id }, order: [['createdAt', 'DESC']], limit: 30 }));
