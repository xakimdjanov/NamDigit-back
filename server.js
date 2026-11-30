require('dotenv').config({ quiet: true });
const http = require('http');
const { sequelize } = require('./models');
const { createApp } = require('./app');
const { startBot } = require('./bot/bot');
const socket = require('./socket');
const seed = require('./seed');
const { deadlineReminders } = require('./controllers/assignmentController');

const origins = (process.env.CLIENT_URLS || '').split(',').map((s) => s.trim()).filter(Boolean);
const server = http.createServer(createApp(origins));
const PORT = process.env.PORT || 5050;

(async () => {
  await sequelize.authenticate();
  await sequelize.sync({ alter: process.env.DB_ALTER === 'true' });
  await seed();
  socket.init(server, origins);
  server.listen(PORT, () => console.log(`🚀 ${process.env.APP_NAME || 'EduMind'} API: http://localhost:${PORT}/api/v1  ·  Docs: http://localhost:${PORT}/api/docs`));
  startBot();
  // Topshiriq muddati eslatmalari — har soatda
  const tick = () => deadlineReminders().catch((e) => console.error('Eslatma xatosi:', e.message));
  setInterval(tick, 3600e3).unref();
  setTimeout(tick, 10e3).unref();
})().catch((e) => {
  console.error('Server ishga tushmadi:', e.message);
  process.exit(1);
});
