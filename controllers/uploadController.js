const fs = require('fs');
const { TYPES } = require('../middleware/upload');

// POST /uploads (form-data: file) — tur bo'yicha hajm cheklovi
exports.upload = (req, res) => {
  if (!req.file) return res.status(400).json({ message: 'Fayl tanlanmagan' });
  if (req.user.role === 'student' && req.file.kind === 'video') {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ message: 'Videoni YouTube yoki Google Drive havolasi orqali yuboring' });
  }
  const max = TYPES[req.file.kind].max;
  if (req.file.size > max * 1024 * 1024) {
    fs.unlink(req.file.path, () => {});
    return res.status(400).json({ message: `Fayl hajmi ${max} MB dan oshmasligi kerak` });
  }
  res.status(201).json({ url: `/uploads/${req.file.filename}`, kind: req.file.kind, name: req.file.originalname, size: req.file.size });
};
