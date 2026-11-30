const router = require('express').Router();
const c = require('../controllers/notificationController');
const { protect } = require('../middleware/auth');

router.use(protect);
router.get('/', c.list);
router.get('/unread', c.unread);
router.put('/read', c.read);

module.exports = router;
