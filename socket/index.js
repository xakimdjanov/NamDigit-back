const { Server } = require('socket.io');
const { User } = require('../models');
const { verify } = require('../utils/token');

let io = null;

exports.init = (server, origins) => {
  io = new Server(server, { cors: { origin: origins.length ? origins : true } });

  io.use(async (socket, next) => {
    try {
      const payload = verify(socket.handshake.auth?.token);
      if (payload.purpose) throw new Error('bad token');
      const user = await User.findByPk(payload.id);
      if (!user || user.status !== 'active') throw new Error('inactive');
      socket.user = user;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const u = socket.user;
    socket.join(`user:${u.id}`);
    if (u.role === 'coordinator' && u.schoolId) socket.join(`school:${u.schoolId}`);
    if (u.role === 'superadmin') socket.join('admins');
  });
};

// Chat xabari: o'quvchiga, maktab supportlariga va adminlarga
exports.emitMessage = (message, schoolId) => {
  io?.to(`user:${message.studentId}`).to(`school:${schoolId}`).to('admins').emit('chat:message', message);
};

exports.emitNotification = (userId, notification) => {
  io?.to(`user:${userId}`).emit('notification', notification);
};
