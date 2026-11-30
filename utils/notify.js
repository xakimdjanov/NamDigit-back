const { Notification, User } = require('../models');
const { emitNotification } = require('../socket');
const bot = require('../bot/bot');

/**
 * Bildirishnoma: platforma ichida (real vaqt) + Telegram (ulangan bo'lsa)
 * userIds: id yoki id lar massivi
 */
module.exports = async function notify(userIds, { type = 'info', title, body, link, telegram = true }) {
  const ids = [...new Set([].concat(userIds).filter(Boolean))];
  if (!ids.length) return;
  const rows = await Notification.bulkCreate(ids.map((userId) => ({ userId, type, title, body, link })));
  rows.forEach((n) => emitNotification(n.userId, n.toJSON()));
  if (!telegram) return;
  const users = await User.findAll({ where: { id: ids }, attributes: ['id', 'telegramId'] });
  users.forEach((u) => bot.notify(u.telegramId, `🔔 ${title}${body ? `\n\n${body}` : ''}`));
};
