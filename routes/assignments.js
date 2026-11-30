const router = require('express').Router();
const c = require('../controllers/assignmentController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/my', allow('student'), c.my);
router.get('/manage', allow('superadmin', 'mentor'), c.manageList);
router.get('/:id', c.getOne);
router.post('/:id/submit', allow('student'), c.submit);
router.post('/', allow('superadmin', 'mentor'), c.create);
router.put('/:id', allow('superadmin', 'mentor'), c.update);
router.delete('/:id', allow('superadmin', 'mentor'), c.remove);

module.exports = router;
