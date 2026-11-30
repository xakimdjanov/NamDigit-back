const { Telegraf, Markup } = require('telegraf');
const { Op } = require('sequelize');
const { User, School, TelegramSession, LoginHistory } = require('../models');
const { normPhone } = require('../utils/http');

let bot = null;
let botUsername = null;

const APP = () => process.env.APP_NAME || 'EduMind';
const HISTORY_BTN = '📜 Kirish tarixi';
const PROFILE_BTN = '👤 Hisobim';
const keyboard = Markup.keyboard([
  [Markup.button.contactRequest('📱 Telefon raqamni ulashish')],
  [HISTORY_BTN, PROFILE_BTN],
]).resize();

const fmtDate = (d) => new Date(d).toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' });
const ROLE = { superadmin: 'Super admin', mentor: 'Mentor', coordinator: 'Maktab koordinatori (support)', student: 'O‘quvchi' };
const STATUS = { active: '✅ Faol', pending: '⏳ Moderatsiyada', rejected: '❌ Rad etilgan', blocked: '⛔ Bloklangan' };

const findUser = (ctx) => User.findOne({ where: { telegramId: String(ctx.from.id) }, include: School });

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

function createBot(token) {
  const b = new Telegraf(token);

  b.start(async (ctx) => {
    if (ctx.payload) {
      const s = await TelegramSession.findOne({ where: { token: ctx.payload } });
      if (!s || s.status !== 'pending' || s.expiresAt < new Date())
        return ctx.reply('❌ Havola eskirgan. Saytdan qaytadan urinib ko‘ring.', keyboard);
      await s.update({ telegramId: String(ctx.from.id) });
      return ctx.reply(`👋 Assalomu alaykum!\n\n${APP()} hisobingizni tasdiqlash uchun pastdagi «📱 Telefon raqamni ulashish» tugmasini bosing.`, keyboard);
    }
    return ctx.reply(
      `👋 ${APP()} botiga xush kelibsiz!\n\nBu bot orqali:\n• telefon raqamingizni tasdiqlaysiz\n• hisobingizga kirishlar haqida xabar olasiz\n• parolni tiklash kodini olasiz\n\n🌐 ${process.env.SITE_URL}`,
      keyboard,
    );
  });

  b.on('contact', async (ctx) => {
    const c = ctx.message.contact;
    if (c.user_id !== ctx.from.id) return ctx.reply('❌ Faqat o‘zingizning raqamingizni ulashing.', keyboard);

    const phone = normPhone(c.phone_number);
    const tgId = String(ctx.from.id);
    const session = await TelegramSession.findOne({
      where: { telegramId: tgId, status: 'pending', expiresAt: { [Op.gt]: new Date() } },
      order: [['createdAt', 'DESC']],
    });
    if (!session) {
      const user = await User.findOne({ where: { telegramId: tgId } });
      return ctx.reply(user ? `✅ Raqamingiz hisobingizga ulangan: ${user.phone}` : `ℹ️ Avval saytda ro‘yxatdan o‘ting:\n${process.env.SITE_URL}`, keyboard);
    }

    const user = await User.findByPk(session.userId);
    const others = await User.findAll({ where: { [Op.or]: [{ phone }, { telegramId: tgId }], id: { [Op.ne]: user.id } } });
    if (others.some((o) => o.telegramId === tgId || o.phoneVerified))
      return ctx.reply('❌ Bu raqam yoki Telegram hisob boshqa foydalanuvchiga ulangan.', keyboard);
    for (const o of others) await o.update({ phone: null }); // tasdiqlanmagan eski yozuvdan raqamni bo'shatamiz

    await user.update({ phone, phoneVerified: true, telegramId: tgId, ...(session.purpose === 'verify' && { isVerified: true }) });
    await session.update({ status: 'confirmed' });

    const msg = session.purpose === 'link'
      ? '✅ Telefon raqamingiz hisobingizga ulandi!'
      : user.role === 'coordinator'
        ? '✅ Raqamingiz tasdiqlandi!\n\nArizangiz moderatsiyaga yuborildi. Admin tasdiqlagach shu yerga xabar beramiz.'
        : '✅ Raqamingiz tasdiqlandi! Saytga qayting — hisobingiz tayyor.';
    return ctx.reply(`${msg}\n📱 ${phone}`, keyboard);
  });

  b.hears(HISTORY_BTN, showHistory);
  b.hears(PROFILE_BTN, showProfile);
  b.command('tarix', showHistory);
  b.command('hisob', showProfile);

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

// Foydalanuvchiga xabar yuborish (bot ishlamasa false)
function notify(telegramId, text) {
  if (!bot || !botUsername || !telegramId) return false;
  bot.telegram.sendMessage(telegramId, text).catch(() => {});
  return true;
}

module.exports = { startBot, createBot, notify, getBotUsername: () => botUsername };
