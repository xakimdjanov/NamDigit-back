const router = require('express').Router();
const c = require('../controllers/publicController');

router.get('/home', c.home);

module.exports = router;
