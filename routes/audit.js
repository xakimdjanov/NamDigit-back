const router = require('express').Router();
const c = require('../controllers/auditController');
const { protect, allow } = require('../middleware/auth');

router.get('/', protect, allow('superadmin'), c.list);

module.exports = router;
