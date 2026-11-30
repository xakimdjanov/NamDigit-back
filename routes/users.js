const router = require('express').Router();
const c = require('../controllers/userController');
const { protect, allow } = require('../middleware/auth');

const admin = allow('superadmin');
router.use(protect, allow('superadmin', 'coordinator'));
router.get('/', c.list);
router.get('/history', c.history);
router.get('/applications', admin, c.applications);
router.get('/:id', c.getOne);
router.get('/:id/activity', admin, c.activity);
router.post('/', admin, c.create);
router.put('/:id', admin, c.update);
router.put('/:id/password', admin, c.resetPassword);
router.put('/:id/approve', admin, c.approve);
router.put('/:id/reject', admin, c.reject);
router.put('/:id/student-status', c.studentStatus);
router.put('/:id/club', c.club);
router.delete('/:id', admin, c.remove);

module.exports = router;
