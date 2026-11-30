const router = require('express').Router();
const c = require('../controllers/lessonController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/:id', c.getOne);
router.post('/:id/complete', allow('student'), c.complete);
router.delete('/:id/complete', allow('student'), c.complete);
router.post('/', allow('superadmin', 'mentor'), c.create);
router.put('/:id', allow('superadmin', 'mentor'), c.update);
router.delete('/:id', allow('superadmin', 'mentor'), c.remove);

module.exports = router;
