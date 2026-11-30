const { AuditLog } = require('../models');

// Muhim amalni audit jurnaliga yozadi (xatoda asosiy jarayonni to'xtatmaydi)
module.exports = (req, action, entity, entityId, details) =>
  AuditLog.create({
    userId: req.user?.id || null,
    action,
    entity,
    entityId: entityId != null ? String(entityId) : null,
    details: details || null,
    ip: req.ip,
  }).catch((e) => console.error('Audit xatosi:', e.message));
