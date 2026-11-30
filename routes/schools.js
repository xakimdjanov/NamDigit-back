const router = require('express').Router();
const c = require('../controllers/schoolController');
const { protect, allow } = require('../middleware/auth');

const admin = [protect, allow('superadmin')];
router.get('/public', c.publicList);
router.get('/public/:id', c.publicOne);
router.get('/mine', protect, allow('coordinator'), c.mine);
router.put('/mine', protect, allow('coordinator'), c.updateMine);
router.get('/', ...admin, c.list);
router.post('/', ...admin, c.create);
router.post('/import', ...admin, c.import);
router.get('/:id/statistics', protect, allow('superadmin', 'coordinator'), c.statistics);
router.put('/:id', ...admin, c.update);
router.put('/:id/coordinator', ...admin, c.assignCoordinator);
router.delete('/:id', ...admin, c.remove);

module.exports = router;
