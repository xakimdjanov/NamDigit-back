const router = require('express').Router();
const c = require('../controllers/enrollmentController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/my', allow('student'), c.my);
router.delete('/:id', allow('student'), c.cancel);
router.get('/', allow('superadmin', 'mentor', 'coordinator'), c.list);
router.put('/:id', allow('superadmin', 'mentor', 'coordinator'), c.decide);

module.exports = router;
