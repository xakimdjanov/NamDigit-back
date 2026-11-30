const router = require('express').Router();
const c = require('../controllers/chatController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/unread', c.unread);
router.get('/my', allow('student'), c.my);
router.post('/send', allow('student', 'superadmin', 'coordinator'), c.send);
router.put('/read', allow('student'), c.read);
router.put('/read/:studentId', allow('superadmin', 'coordinator'), c.read);
router.get('/threads', allow('superadmin', 'coordinator'), c.threads);
router.get('/students', allow('superadmin', 'coordinator'), c.students);
router.get('/messages/:studentId', allow('superadmin', 'coordinator'), c.messages);

module.exports = router;
