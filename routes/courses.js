const router = require('express').Router();
const c = require('../controllers/courseController');
const { protect, allow, optionalAuth } = require('../middleware/auth');

router.get('/', optionalAuth, c.publicList);
router.get('/manage', protect, allow('superadmin', 'mentor'), c.manageList);
router.get('/:id', optionalAuth, c.publicOne);
router.get('/:id/results', protect, allow('superadmin', 'mentor', 'coordinator'), c.results);
router.post('/:id/enroll', protect, allow('student'), c.enroll);
router.post('/', protect, allow('superadmin'), c.create);
router.put('/:id/mentors', protect, allow('superadmin'), c.setMentors);
router.put('/:id', protect, allow('superadmin'), c.update);
router.delete('/:id', protect, allow('superadmin'), c.remove);

module.exports = router;
