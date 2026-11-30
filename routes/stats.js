const router = require('express').Router();
const c = require('../controllers/statsController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/dashboard', allow('superadmin', 'mentor', 'coordinator'), c.dashboard);
router.get('/me', allow('student'), c.me);

module.exports = router;
