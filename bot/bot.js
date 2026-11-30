const { Telegraf, Markup } = require('telegraf');
const { Op } = require('sequelize');
const { User, School, TelegramSession, LoginHistory } = require('../models');
const { normPhone } = require('../utils/http');

let bot = null;
let botUsername = null;

const APP = () => process.env.APP_NAME || 'EduMind';
const getAdminId = () => process.env.ADMIN_ID || process.env.ADMIN_TELEGRAM_ID || '6519831069';

const HISTORY_BTN = '📜 Kirish tarixi';
const PROFILE_BTN = '👤 Hisobim';
const ADMIN_CONTACT_BTN = '👨‍💻 Admin bilan bog‘lanish';

const keyboard = Markup.keyboard([
  [Markup.button.contactRequest('📱 Telefon raqamni ulashish')],
  [HISTORY_BTN, PROFILE_BTN],
  [ADMIN_CONTACT_BTN],
]).resize();

const adminLinkKeyboard = Markup.inlineKeyboard([
  [Markup.button.url('✉️ @xakimdjanov7 ga yozish', 'https://t.me/xakimdjanov7')],
]);

const fmtDate = (d) => new Date(d).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' });
const ROLE = { superadmin: 'Super admin', mentor: 'Mentor', coordinator: 'Maktab koordinatori (support)', student: 'O‘quvchi' };
const STATUS = { active: '✅ Faol', pending: '⏳ Moderatsiyada', rejected: '❌ Rad etilgan', blocked: '⛔ Bloklangan' };

const findUser = (ctx) => User.findOne({ where: { telegramId: String(ctx.from.id) }, include: School });

// Foydalanuvchiga xabar yuborish (bot ishlamasa false)
function notify(telegramId, text, extra = {}) {
  if (!bot || !botUsername || !telegramId) return false;
  bot.telegram.sendMessage(telegramId, text, extra).catch(() => {});
  return true;
}

// Bosh adminga xabar yuborish (6519831069 yoki .env ADMIN_ID)
function notifyAdmin(text, extra = {}) {
  const adminId = getAdminId();
  if (!bot || !adminId) return false;
  bot.telegram.sendMessage(adminId, text, { parse_mode: 'HTML', ...extra }).catch((e) => {
    console.error('Admin notify xatosi:', e.message);
  });
  return true;
}

// Moderatsiyaga yangi ariza kelganda adminga bildirishnoma yuborish
function notifyModeration({ title, user, phone, extraText = '' }) {
  const adminId = getAdminId();
  if (!bot || !adminId) return false;

  const adminUrl = process.env.ADMIN_URL || 'https://edu-mind-admin.vercel.app';
  const roleName = user?.role ? (ROLE[user.role] || user.role) : 'Foydalanuvchi';
  const schoolText = user?.School ? `${user.School.number}-maktab` : (user?.schoolId ? `${user.schoolId}-maktab` : '—');

  const lines = [
    `⏳ <b>${title || 'Yangi moderatsiya arizasi!'}</b>`,
    '',
    user?.fullName ? `👤 <b>F.I.O:</b> ${user.fullName}` : '',
    phone || user?.phone ? `📱 <b>Telefon:</b> ${phone || user?.phone}` : '',
    user?.email ? `📧 <b>Email:</b> ${user.email}` : '',
    `🎭 <b>Rol:</b> ${roleName}`,
    user?.position ? `💼 <b>Lavozim:</b> ${user.position}` : '',
    `🏫 <b>Maktab:</b> ${schoolText}`,
    extraText ? `📝 <b>Tafsilot:</b> ${extraText}` : '',
    `⏰ <b>Vaqt:</b> ${fmtDate(new Date())}`,
    '',
    `🔗 <a href="${adminUrl}">Boshqaruv paneliga o‘tish</a>`,
  ].filter(Boolean).join('\n');

  bot.telegram.sendMessage(adminId, lines, {
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [[
        { text: '🔍 Boshqaruv panelida ochish', url: `${adminUrl}/applications` },
      ]],
    },
  }).catch((e) => console.error('Admin moderatsiya xatosi:', e.message));

  return true;
}

async function showHistory(ctx) {
  const user = await findUser(ctx);
  if (!user) return ctx.reply('Hisobingiz topilmadi. Avval saytda ro‘yxatdan o‘ting.', keyboard);
  const list = await LoginHistory.findAll({ where: { userId: user.id }, order: [['createdAt', 'DESC']], limit: 10 });
  if (!list.length) return ctx.reply('Kirish tarixi hozircha bo‘sh.', keyboard);
  const lines = list.map((h) =>
    `${h.success ? '✅' : '❌'} ${fmtDate(h.createdAt)}\n     ${h.device || ''} · ${h.app === 'admin' ? 'Panel' : 'Sayt'}${h.ip ? ` · ${h.ip}` : ''}`);
  return ctx.reply(`📜 Oxirgi 10 ta kirish:\n\n${lines.join('\n\n')}`, keyboard);
}

async function showProfile(ctx) {
  const u = await findUser(ctx);
  if (!u) return ctx.reply('Hisobingiz topilmadi. Avval saytda ro‘yxatdan o‘ting.', keyboard);
  return ctx.reply(
    `👤 ${u.fullName}\n${ROLE[u.role]}${u.School ? `\n🏫 ${u.School.number}-maktab — ${u.School.name}` : ''}${u.grade ? `\n🎓 ${u.grade}-sinf` : ''}\n📧 ${u.email}\n📱 ${u.phone || '—'}\nHolat: ${STATUS[u.status]}`,
    keyboard,
  );
}

async function showAdminContact(ctx) {
  return ctx.reply(
    '👨‍💻 <b>Admin bilan bog‘lanish</b>\n\nSavollar, takliflar yoki platformaga oid har qanday masalada admin bilan bog‘lanishingiz mumkin:\n\n👉 @xakimdjanov7',
    { parse_mode: 'HTML', ...adminLinkKeyboard },
  );
}

// Telefon raqamni ulash / tasdiqlash (contact orqali yoki qo'lda yozilgan raqam orqali)
async function linkPhoneNumber(ctx, rawPhone) {
  const phone = normPhone(rawPhone);
  const digits = String(rawPhone || '').replace(/\D/g, '');

  if (!phone || digits.length < 9) {
    return ctx.reply(
      '❌ Noto‘g‘ri telefon raqami formati.\n\nIltimos, pastdagi «📱 Telefon raqamni ulashish» tugmasi orqali yuboring yoki raqamingizni to‘liq yozing (masalan: <code>+9985055701920</code>).\n\nSavollar bo‘lsa: @xakimdjanov7',
      { parse_mode: 'HTML', ...keyboard },
    );
  }

  const tgId = String(ctx.from.id);
  const session = await TelegramSession.findOne({
    where: { telegramId: tgId, status: 'pending', expiresAt: { [Op.gt]: new Date() } },
    order: [['createdAt', 'DESC']],
  });

  if (!session) {
    const user = await User.findOne({ where: { telegramId: tgId }, include: School });
    if (user) {
      return ctx.reply(`✅ Raqamingiz hisobingizga ulangan: <b>${user.phone}</b>`, { parse_mode: 'HTML', ...keyboard });
    }

    // Sessiya bo'lmasa, shu raqam bilan saytdan ro'yxatdan o'tgan foydalanuvchini tekshiramiz
    const userByPhone = await User.findOne({ where: { phone }, include: School });
    if (userByPhone && !userByPhone.telegramId) {
      await userByPhone.update({ telegramId: tgId, phoneVerified: true });
      if (userByPhone.role === 'coordinator' || userByPhone.status === 'pending') {
        notifyModeration({
          title: 'Yangi koordinator arizasi (Bot orqali raqam bog‘landi)',
          user: userByPhone,
          phone,
        });
      }
      return ctx.reply(
        `✅ Hisobingiz muvaffaqiyatli ulandi!\n\n👤 ${userByPhone.fullName}\n📱 ${phone}\n\nSaytga qaytishingiz mumkin:\n🌐 ${process.env.SITE_URL || 'https://edu-mind-one.vercel.app'}`,
        keyboard,
      );
    }

    return ctx.reply(
      `ℹ️ Telegram hisobingiz hali platformaga ulanmagan.\n\nAvval saytda ro‘yxatdan o‘ting va Telegram orqali tasdiqlash havolasidan kiring:\n🌐 ${process.env.SITE_URL || 'https://edu-mind-one.vercel.app'}\n\nAgar yordam kerak bo‘lsa, admin bilan bog‘laning: @xakimdjanov7`,
      { parse_mode: 'HTML', ...keyboard },
    );
  }

  const user = await User.findByPk(session.userId, { include: School });
  if (!user) return ctx.reply('❌ Foydalanuvchi topilmadi.', keyboard);

  const others = await User.findAll({ where: { [Op.or]: [{ phone }, { telegramId: tgId }], id: { [Op.ne]: user.id } } });
  if (others.some((o) => o.telegramId === tgId || o.phoneVerified)) {
    return ctx.reply('❌ Bu raqam yoki Telegram hisob boshqa foydalanuvchiga ulangan.\n\nSavollar bo‘lsa adminga murojaat qiling: @xakimdjanov7', keyboard);
  }
  for (const o of others) await o.update({ phone: null });

  await user.update({ phone, phoneVerified: true, telegramId: tgId, ...(session.purpose === 'verify' && { isVerified: true }) });
  await session.update({ status: 'confirmed' });

  // Moderatsiyaga kelgan bo'lsa adminga xabar yuborish
  if (user.role === 'coordinator' || user.status === 'pending') {
    notifyModeration({
      title: 'Yangi koordinator arizasi (Telefon tasdiqlandi)',
      user,
      phone,
    });
  }

  const msg = session.purpose === 'link'
    ? '✅ Telefon raqamingiz hisobingizga muvaffaqiyatli ulandi!'
    : user.role === 'coordinator'
      ? '✅ Raqamingiz tasdiqlandi!\n\nArizangiz moderatsiyaga yuborildi. Admin tasdiqlagach shu yerga xabar beramiz.\n\nAdmin bilan bog‘lanish: @xakimdjanov7'
      : '✅ Raqamingiz tasdiqlandi! Saytga qayting — hisobingiz tayyor.';

  return ctx.reply(`${msg}\n📱 ${phone}`, keyboard);
}

function createBot(token) {
  const b = new Telegraf(token);

  b.start(async (ctx) => {
    // 1. Adminga botga kirgan foydalanuvchi haqida xabar yuborish
    try {
      const from = ctx.from || {};
      const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || 'Noma’lum';
      const userTag = from.username ? `@${from.username}` : 'Mavjud emas';
      const startMsg = [
        '🚀 <b>Botga yangi foydalanuvchi kirdi (/start):</b>',
        '',
        `👤 <b>Ism:</b> ${name}`,
        `🆔 <b>Telegram ID:</b> <code>${from.id}</code>`,
        `🔗 <b>Username:</b> ${userTag}`,
        `⏰ <b>Vaqt:</b> ${fmtDate(new Date())}`,
        ctx.payload ? `🔑 <b>Token (Payload):</b> <code>${ctx.payload}</code>` : '',
      ].filter(Boolean).join('\n');

      notifyAdmin(startMsg);
    } catch (e) {
      console.error('Start admin notify xatosi:', e.message);
    }

    // 2. Token payload orqali tasdiqlash
    if (ctx.payload) {
      const s = await TelegramSession.findOne({ where: { token: ctx.payload } });
      if (!s || s.status !== 'pending' || s.expiresAt < new Date())
        return ctx.reply('❌ Havola eskirgan. Saytdan qaytadan urinib ko‘ring.', keyboard);
      await s.update({ telegramId: String(ctx.from.id) });
      return ctx.reply(
        `👋 Assalomu alaykum!\n\n${APP()} hisobingizni tasdiqlash uchun pastdagi «📱 Telefon raqamni ulashish» tugmasini bosing yoki telefon raqamingizni yozib yuboring (masalan: <code>+9985055701920</code>).\n\nSavollar bo‘lsa: @xakimdjanov7`,
        { parse_mode: 'HTML', ...keyboard },
      );
    }

    return ctx.reply(
      `👋 <b>${APP()} botiga xush kelibsiz!</b>\n\nBu bot orqali:\n• telefon raqamingizni tasdiqlaysiz\n• hisobingizga kirishlar haqida xabar olasiz\n• parolni tiklash kodini olasiz\n\nPastdagi «📱 Telefon raqamni ulashish» tugmasini bosing yoki raqamingizni yozing (masalan: <code>+9985055701920</code>).\n\n👨‍💻 Admin: @xakimdjanov7\n🌐 ${process.env.SITE_URL || 'https://edu-mind-one.vercel.app'}`,
      { parse_mode: 'HTML', ...keyboard },
    );
  });

  b.on('contact', async (ctx) => {
    const c = ctx.message.contact;
    if (c.user_id !== ctx.from.id) return ctx.reply('❌ Faqat o‘zingizning raqamingizni ulashing.', keyboard);
    await linkPhoneNumber(ctx, c.phone_number);
  });

  b.hears(HISTORY_BTN, showHistory);
  b.hears(PROFILE_BTN, showProfile);
  b.hears(ADMIN_CONTACT_BTN, showAdminContact);
  b.command('tarix', showHistory);
  b.command('hisob', showProfile);
  b.command('admin', showAdminContact);

  b.on('text', async (ctx) => {
    const text = (ctx.message.text || '').trim();

    // Telefon raqami formatini tekshirish (+998..., 998..., 5055701920, 901234567...)
    const cleanDigits = text.replace(/[\s\-\(\)\+]/g, '');
    const isPhoneLike = /^(998\d{9}|\d{9})$/.test(cleanDigits) || /^\+998\d{9}$/.test(text.replace(/\s+/g, ''));

    if (isPhoneLike) {
      return linkPhoneNumber(ctx, text);
    }

    // Raqam bo'lmagan boshqa har qanday matn yozilsa
    return ctx.reply(
      `📱 <b>Telefon raqamingizni yuborish uchun:</b>\n\nPastdagi «📱 Telefon raqamni ulashish» tugmasi orqali yuboring yoki telefon raqamingizni to‘liq yozing (masalan: <code>+9985055701920</code>).\n\n👨‍💻 <b>Admin bilan bog‘lanish:</b>\nSavollar yoki yordam uchun admin bilan bog‘laning: @xakimdjanov7`,
      { parse_mode: 'HTML', ...keyboard },
    );
  });

  b.catch((err, ctx) => {
    console.error('Bot xatosi:', err.message);
    ctx.reply('⚠️ Xatolik yuz berdi, qaytadan urinib ko‘ring.').catch(() => {});
  });

  return b;
}

function startBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return console.log('⚠️  TELEGRAM_BOT_TOKEN yo‘q — bot ishga tushmadi');

  bot = createBot(token);
  bot.telegram.getMe()
    .then((me) => { botUsername = me.username; console.log(`🤖 Bot: @${me.username}`); })
    .catch((e) => console.error('Bot tokeni xato:', e.message));
  bot.launch().catch((e) => console.error('Bot launch xatosi:', e.message));

  process.once('SIGINT', () => bot.stop('SIGINT'));
  process.once('SIGTERM', () => bot.stop('SIGTERM'));
}

module.exports = {
  startBot,
  createBot,
  notify,
  notifyAdmin,
  notifyModeration,
  getBotUsername: () => botUsername,
};
