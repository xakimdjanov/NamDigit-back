// Brevo transactional email API
const APP = () => process.env.APP_NAME || 'EduMind';

const layout = (title, body) => `<!doctype html><html><body style="margin:0;background:#F7F3EC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1D1D1F">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:40px 16px">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#fff;border-radius:24px;padding:40px">
<tr><td style="font-size:22px;font-weight:700;letter-spacing:-.3px;padding-bottom:24px">${APP()}</td></tr>
<tr><td style="font-size:20px;font-weight:600;padding-bottom:12px">${title}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#424245">${body}</td></tr>
<tr><td style="font-size:12px;color:#86868B;padding-top:32px">Bu xat avtomatik yuborildi. Agar siz so‘ramagan bo‘lsangiz, e’tibor bermang.</td></tr>
</table></td></tr></table></body></html>`;

const codeBlock = (code) =>
  `<div style="font-size:34px;font-weight:700;letter-spacing:10px;background:#F5F5F7;border-radius:16px;padding:18px;text-align:center;margin:20px 0;color:#1D1D1F">${code}</div>`;

async function send(to, subject, html, devNote) {
  const key = process.env.BREVO_API_KEY;
  if (!key) {
    console.log(`📧 [DEV] ${to} — ${subject}${devNote ? ` — ${devNote}` : ''}`);
    return;
  }
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: { email: process.env.BREVO_SENDER_EMAIL, name: process.env.BREVO_SENDER_NAME || APP() },
      to: [{ email: to }],
      subject,
      htmlContent: html,
    }),
  });
  if (!res.ok) {
    console.error('Brevo xatosi:', res.status, await res.text());
    throw Object.assign(new Error('Email yuborilmadi, birozdan so‘ng qayta urinib ko‘ring'), { status: 502 });
  }
}

exports.isConfigured = () => Boolean(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);

exports.sendCode = (to, code, purpose) => {
  const reset = purpose === 'reset';
  const title = reset ? 'Parolni tiklash kodi' : 'Tasdiqlash kodi';
  const text = reset ? 'Parolingizni tiklash uchun quyidagi koddan foydalaning:' : 'Ro‘yxatdan o‘tishni yakunlash uchun quyidagi kodni kiriting:';
  return send(to, `${APP()} — ${title}`, layout(title, `${text}${codeBlock(code)}Kod 10 daqiqa amal qiladi.`), `kod: ${code}`);
};

exports.sendApproved = (user) =>
  send(user.email, `${APP()} — arizangiz tasdiqlandi`, layout('Arizangiz tasdiqlandi 🎉',
    `Hurmatli ${user.fullName}, maktab koordinatori sifatidagi arizangiz tasdiqlandi.<br><br>
    <a href="${process.env.ADMIN_URL}" style="display:inline-block;background:#0071E3;color:#fff;text-decoration:none;padding:12px 24px;border-radius:999px;font-weight:600">Panelga kirish</a>`), 'ariza tasdiqlandi');

exports.sendRejected = (user, reason) =>
  send(user.email, `${APP()} — arizangiz rad etildi`, layout('Arizangiz rad etildi',
    `Hurmatli ${user.fullName}, afsuski arizangiz rad etildi.${reason ? `<br><br><b>Sabab:</b> ${reason}` : ''}<br><br>Ma’lumotlarni to‘g‘rilab qayta ariza yuborishingiz mumkin.`), 'ariza rad etildi');

exports.sendNewApplication = (to, user, school) =>
  send(to, `${APP()} — yangi koordinator arizasi`, layout('Yangi ariza',
    `<b>${user.fullName}</b> (${user.position || 'koordinator'})<br>${school.number}-maktab — ${school.name}<br>${user.email} · ${user.phone || ''}<br><br>
    <a href="${process.env.ADMIN_URL}/applications" style="color:#0071E3">Arizani ko‘rish →</a>`), 'yangi ariza');
