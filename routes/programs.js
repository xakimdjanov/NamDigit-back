const router = require('express').Router();
const c = require('../controllers/programController');
const { protect, allow } = require('../middleware/auth');

router.get('/', c.list);
router.get('/:slug', c.getOne);
router.post('/', protect, allow('superadmin'), c.create);
router.put('/:id', protect, allow('superadmin'), c.update);
router.delete('/:id', protect, allow('superadmin'), c.remove);

module.exports = router;
