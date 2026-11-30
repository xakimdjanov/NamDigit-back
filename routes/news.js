const router = require('express').Router();
const c = require('../controllers/newsController');
const { protect, allow } = require('../middleware/auth');

router.get('/', c.publicList);
router.get('/manage', protect, allow('superadmin'), c.list);
router.get('/:id', c.publicOne);
router.post('/', protect, allow('superadmin'), c.create);
router.put('/:id', protect, allow('superadmin'), c.update);
router.delete('/:id', protect, allow('superadmin'), c.remove);

module.exports = router;
