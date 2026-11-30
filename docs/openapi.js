// Route'lardan avtomatik OpenAPI 3 hujjat yaratadi
const TAGS = {
  auth: 'Autentifikatsiya', public: 'Ochiq sahifa', settings: 'Sozlamalar', users: 'Foydalanuvchilar', schools: 'Maktablar',
  programs: 'Yo‘nalishlar', courses: 'Kurslar', modules: 'Modullar', lessons: 'Darslar', assignments: 'Topshiriqlar',
  submissions: 'Javoblar', enrollments: 'Kursga yozilish', projects: 'Loyihalar', news: 'Yangiliklar', events: 'Tadbirlar',
  club: 'IT klub', chat: 'Chat', notifications: 'Bildirishnomalar', stats: 'Statistika', reports: 'Hisobotlar', audit: 'Audit', uploads: 'Fayllar',
};

const PUBLIC = /^(post (\/auth\/(register|login|refresh|logout|forgot|reset))|get \/auth\/telegram\/status|get \/(public|settings\/public|schools\/public|programs|courses|projects\/public|news|events)(\/|$))/;

module.exports = (routers) => {
  const paths = {};
  for (const [name, router] of Object.entries(routers)) {
    for (const layer of router.stack) {
      if (!layer.route) continue;
      const full = `/${name}${layer.route.path === '/' ? '' : layer.route.path}`.replace(/:(\w+)/g, '{$1}');
      const params = [...full.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string' } }));
      for (const method of Object.keys(layer.route.methods)) {
        const key = `${method} ${full.replace(/\{(\w+)\}/g, ':$1')}`;
        (paths[full] ||= {})[method] = {
          tags: [TAGS[name] || name],
          summary: `${method.toUpperCase()} ${full}`,
          parameters: params,
          ...(['post', 'put', 'patch'].includes(method) && { requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } }),
          ...(PUBLIC.test(key) ? {} : { security: [{ bearer: [] }] }),
          responses: { 200: { description: 'OK' }, 400: { description: 'Xato so‘rov' }, 401: { description: 'Avtorizatsiya kerak' }, 403: { description: 'Ruxsat yo‘q' } },
        };
      }
    }
  }
  return {
    openapi: '3.0.3',
    info: { title: 'EduMind API', version: '1.0.0', description: 'Namangan Digital Generation — EduMind platformasi REST API. Barcha so‘rovlar /api/v1 prefiksi bilan.' },
    servers: [{ url: '/api/v1' }],
    components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    paths,
  };
};
