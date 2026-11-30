const router = require('express').Router();
const c = require('../controllers/eventController');
const { protect, allow, optionalAuth } = require('../middleware/auth');

router.get('/', optionalAuth, c.publicList);
router.get('/manage', protect, allow('superadmin', 'coordinator'), c.manageList);
router.post('/propose', protect, allow('coordinator'), c.propose);
router.get('/:id', optionalAuth, c.publicOne);
router.get('/:id/participants', protect, allow('superadmin'), c.participants);
router.post('/:id/register', protect, allow('student'), c.register);
router.delete('/:id/register', protect, allow('student'), c.register);
router.post('/', protect, allow('superadmin'), c.create);
router.put('/:id', protect, allow('superadmin'), c.update);
router.delete('/:id', protect, allow('superadmin'), c.remove);

module.exports = router;
