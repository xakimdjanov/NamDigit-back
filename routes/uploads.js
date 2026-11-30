const router = require('express').Router();
const c = require('../controllers/uploadController');
const upload = require('../middleware/upload');
const { protect } = require('../middleware/auth');
const { uploadLimiter } = require('../middleware/rateLimit');

router.post('/', protect, uploadLimiter, upload.single('file'), c.upload);

module.exports = router;
