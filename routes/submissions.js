const router = require('express').Router();
const c = require('../controllers/submissionController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/my', allow('student'), c.my);
router.get('/', allow('superadmin', 'mentor', 'coordinator'), c.list);
router.get('/:id', allow('superadmin', 'mentor', 'coordinator'), c.getOne);
router.put('/:id/review', allow('superadmin', 'mentor', 'coordinator'), c.review);
router.delete('/:id', allow('superadmin', 'mentor', 'coordinator'), c.remove);

module.exports = router;
