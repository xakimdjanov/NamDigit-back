const { LoginHistory } = require('../models');
const parseDevice = require('./device');
const { notify } = require('../bot/bot');

// Kirishni saqlaydi va Telegram orqali foydalanuvchini ogohlantiradi
exports.logLogin = async (user, app, success, req) => {
  const userAgent = req.headers['user-agent']?.slice(0, 500);
  const device = parseDevice(userAgent);
  await LoginHistory.create({ userId: user.id, app, success, ip: req.ip, device, userAgent });

  if (user.telegramId) {
    const when = new Date().toLocaleString('uz-UZ', { timeZone: 'Asia/Tashkent' });
    notify(user.telegramId, success
      ? `🔐 Hisobingizga kirildi\n\n🕒 ${when}\n💻 ${device}\n🌐 IP: ${req.ip}\n📍 ${app === 'admin' ? 'Boshqaruv paneli' : 'Sayt'}\n\nBu siz bo‘lmasangiz, darhol parolingizni almashtiring.`
      : `⚠️ Hisobingizga noto‘g‘ri parol bilan kirishga urinildi\n\n🕒 ${when}\n💻 ${device}\n🌐 IP: ${req.ip}`);
  }
  return device;
};
