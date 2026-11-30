const settings = require('../utils/settings');
const mail = require('../utils/mail');
const audit = require('../utils/audit');
const { getBotUsername } = require('../bot/bot');
const { httpError } = require('../utils/http');

const full = async () => ({
  platformName: (await settings.get('platformName')) || process.env.APP_NAME || 'EduMind',
  contactEmail: (await settings.get('contactEmail')) || 'info@edumind.uz',
  contactPhone: (await settings.get('contactPhone')) || '+998 69 000 00 00',
  verificationMethod: (await settings.get('verificationMethod')) || 'email',
  studentApproval: Boolean(await settings.get('studentApproval')),
  telegram: { connected: Boolean(getBotUsername()), username: getBotUsername() },
  brevo: { connected: mail.isConfigured(), sender: process.env.BREVO_SENDER_EMAIL || null },
});

// GET /settings/public
exports.publicSettings = async (req, res) =>
  res.json({ appName: process.env.APP_NAME || 'EduMind', verificationMethod: await settings.verificationMethod(), botUsername: getBotUsername() });

exports.get = async (req, res) => res.json(await full());

// PUT /settings { verificationMethod, studentApproval, platformName, contactEmail, contactPhone }
exports.update = async (req, res) => {
  const { verificationMethod, studentApproval, platformName, contactEmail, contactPhone } = req.body;
  if (verificationMethod !== undefined) {
    if (!['email', 'telegram'].includes(verificationMethod)) throw httpError(400, 'Noto‘g‘ri usul');
    if (verificationMethod === 'telegram' && !getBotUsername()) throw httpError(400, 'Avval Telegram botni ulang (.env → TELEGRAM_BOT_TOKEN)');
    await settings.set('verificationMethod', verificationMethod);
  }
  if (studentApproval !== undefined) await settings.set('studentApproval', Boolean(studentApproval));
  if (platformName !== undefined) await settings.set('platformName', platformName);
  if (contactEmail !== undefined) await settings.set('contactEmail', contactEmail);
  if (contactPhone !== undefined) await settings.set('contactPhone', contactPhone);
  audit(req, 'settings', 'Setting', null, req.body);
  res.json(await full());
};
