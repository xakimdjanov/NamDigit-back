const router = require('express').Router();
const c = require('../controllers/projectController');
const { protect, allow } = require('../middleware/auth');

router.get('/public', c.publicList);
router.get('/public/:id', c.publicOne);
router.get('/my', protect, allow('student'), c.my);
router.get('/my/:id', protect, allow('student'), c.getMine);
router.post('/', protect, allow('student'), c.create);
router.put('/:id', protect, allow('student'), c.update);
router.delete('/:id', protect, allow('student'), c.remove);
router.post('/:id/submit', protect, allow('student'), c.submit);
router.get('/', protect, allow('superadmin', 'coordinator'), c.manageList);
router.put('/:id/moderate', protect, allow('superadmin'), c.moderate);

module.exports = router;
