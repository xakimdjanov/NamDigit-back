const router = require('express').Router();
const c = require('../controllers/statsController');
const { protect, allow } = require('../middleware/auth');

router.use(protect);
router.get('/schools', allow('superadmin'), c.schoolsReport);
router.get('/courses', allow('superadmin'), c.coursesReport);
router.get('/mentors', allow('superadmin'), c.mentorsReport);
router.get('/students', allow('superadmin', 'coordinator'), c.studentsReport);

module.exports = router;
