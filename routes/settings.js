const router = require('express').Router();
const c = require('../controllers/settingsController');
const { protect, allow } = require('../middleware/auth');

router.get('/public', c.publicSettings);
router.get('/', protect, allow('superadmin'), c.get);
router.put('/', protect, allow('superadmin'), c.update);

module.exports = router;
