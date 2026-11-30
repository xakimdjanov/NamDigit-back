const multer = require('multer');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(UPLOAD_DIR)) {
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

// Ruxsat etilgan turlar (MIME + kengaytma tekshiriladi)
const TYPES = {
  image: { mime: /^image\/(png|jpe?g|webp|gif|svg\+xml)$/, ext: /\.(png|jpe?g|webp|gif|svg)$/i, max: 20 },
  video: { mime: /^video\/(mp4|webm|quicktime)$/, ext: /\.(mp4|webm|mov)$/i, max: 1024 },
  document: {
    mime: /^(application\/(pdf|zip|x-zip-compressed|x-rar-compressed|msword|vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|presentationml\.presentation|spreadsheetml\.sheet)|vnd\.ms-powerpoint)|text\/(plain|markdown|x-markdown))$/,
    ext: /\.(pdf|zip|rar|docx?|pptx?|xlsx|txt|md)$/i,
    max: 50,
  },
};

const kindOf = (file) => Object.keys(TYPES).find((k) => TYPES[k].mime.test(file.mimetype) && TYPES[k].ext.test(file.originalname));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).toLowerCase()}`),
});

const upload = multer({
  storage,
  limits: { fileSize: TYPES.video.max * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const kind = kindOf(file);
    if (!kind) return cb(Object.assign(new Error('Bu turdagi faylga ruxsat yo‘q'), { status: 400 }));
    file.kind = kind;
    cb(null, true);
  },
});

module.exports = upload;
module.exports.TYPES = TYPES;
module.exports.UPLOAD_DIR = UPLOAD_DIR;
