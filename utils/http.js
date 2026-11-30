// Controller ichida xato tashlash: throw httpError(400, 'Xabar', { step: 'verify' })
exports.httpError = (status, message, extra) => Object.assign(new Error(message), { status, extra });

exports.normEmail = (e) => String(e || '').trim().toLowerCase();

// +998901234567 ko'rinishiga keltiradi
exports.normPhone = (p) => {
  let d = String(p || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.length === 9) d = '998' + d;
  return '+' + d;
};

exports.EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
