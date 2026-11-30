const router = require('express').Router();
const c = require('../controllers/clubController');
const { protect, allow } = require('../middleware/auth');

router.use(protect, allow('superadmin', 'coordinator'));
router.get('/meetings', c.meetings);
router.post('/meetings', allow('coordinator'), c.createMeeting);
router.put('/meetings/:id', c.updateMeeting);
router.delete('/meetings/:id', c.removeMeeting);
router.get('/meetings/:id/attendance', c.attendance);
router.put('/meetings/:id/attendance', allow('coordinator'), c.saveAttendance);
router.get('/reports', c.reports);
router.post('/reports', allow('coordinator'), c.submitReport);
router.delete('/reports/:id', c.removeReport);

module.exports = router;
