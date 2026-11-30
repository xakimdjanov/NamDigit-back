const router = require('express').Router();
const c = require('../controllers/moduleController');
const { protect, allow } = require('../middleware/auth');

router.use(protect, allow('superadmin', 'mentor'));
router.post('/', c.create);
router.put('/:id', c.update);
router.delete('/:id', c.remove);

module.exports = router;
