const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const { apiLimiter } = require('./middleware/rateLimit');
const buildSpec = require('./docs/openapi');

// Modul nomi → route fayli (/api/v1/<nom>)
const MODULES = ['auth', 'public', 'settings', 'users', 'schools', 'programs', 'courses', 'modules', 'lessons', 'assignments',
  'submissions', 'enrollments', 'projects', 'news', 'events', 'club', 'chat', 'notifications', 'stats', 'reports', 'audit', 'uploads'];

const createApp = (origins = []) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({ origin: true, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true, limit: '10mb' }));
  const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(__dirname, 'uploads');
  if (!require('fs').existsSync(UPLOAD_DIR)) require('fs').mkdirSync(UPLOAD_DIR, { recursive: true });
  app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));

  const api = express.Router();
  api.get('/health', (req, res) => res.json({ ok: true, time: new Date() }));
  const routers = {};
  for (const name of MODULES) {
    routers[name] = require(`./routes/${name}`);
    api.use(`/${name}`, routers[name]);
  }
  app.use('/api/v1', apiLimiter, api);

  // Swagger hujjatlari — /api/docs
  const spec = buildSpec(routers);
  app.get('/api/docs.json', (req, res) => res.json(spec));
  app.use('/api/docs', helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(spec, { customSiteTitle: 'EduMind API' }));

  app.use((req, res) => res.status(404).json({ message: 'Manzil topilmadi' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.name === 'SequelizeUniqueConstraintError') {
      const field = { email: 'Bu email', phone: 'Bu telefon raqam', number: 'Bu maktab raqami', slug: 'Bu slug' }[err.errors?.[0]?.path] || 'Bu yozuv';
      return res.status(409).json({ message: `${field} allaqachon mavjud` });
    }
    if (err.name === 'SequelizeValidationError') {
      const messages = err.errors.map((e) => {
        if (e.type === 'notNull Violation' || /cannot be null/i.test(e.message)) {
          const fieldMap = {
            title: 'Nomi (sarlavhasi)',
            name: 'Nomi',
            firstName: 'Ism',
            lastName: 'Familiya',
            email: 'Email manzili',
            password: 'Parol',
            role: 'Roli',
            schoolId: 'Maktab',
            courseId: 'Kurs',
            programId: 'Yo‘nalish',
            moduleId: 'Modul',
            lessonId: 'Dars',
            text: 'Xabar matni',
          };
          const label = fieldMap[e.path] || e.path;
          return `${label} kiritilishi shart`;
        }
        return e.message;
      });
      return res.status(400).json({ message: messages.join(', ') });
    }
    if (err.name === 'SequelizeForeignKeyConstraintError') return res.status(400).json({ message: 'Bog‘liq yozuv topilmadi yoki ishlatilmoqda' });
    if (err.name === 'SequelizeDatabaseError' && /invalid input/i.test(err.message)) return res.status(400).json({ message: 'Noto‘g‘ri qiymat' });
    if (err.name === 'MulterError') return res.status(400).json({ message: err.code === 'LIMIT_FILE_SIZE' ? 'Fayl hajmi juda katta' : err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ message: 'Noto‘g‘ri JSON' });
    if (!err.status || err.status >= 500) console.error(err);
    res.status(err.status || 500).json({ message: err.status ? err.message : 'Server xatosi', ...err.extra });
  });
  return app;
};

module.exports = { createApp, MODULES };
