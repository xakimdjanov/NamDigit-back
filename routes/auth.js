const router = require('express').Router();
const c = require('../controllers/authController');
const { protect, protectVerify } = require('../middleware/auth');
const { authLimiter, codeLimiter } = require('../middleware/rateLimit');

router.post('/register', authLimiter, c.register);
router.post('/login', authLimiter, c.login);
router.post('/refresh', authLimiter, c.refresh);
router.post('/logout', c.logout);
router.post('/forgot', codeLimiter, c.forgot);
router.post('/reset', authLimiter, c.reset);

router.get('/verify', protectVerify, c.verifyInfo);
router.post('/verify/resend', codeLimiter, protectVerify, c.resendCode);
router.post('/verify/email', authLimiter, protectVerify, c.verifyEmail);
router.post('/verify/telegram', protectVerify, c.verifyTelegram);
router.get('/telegram/status/:token', c.telegramStatus);

router.post('/telegram/link', protect, c.linkTelegram);
router.get('/me', protect, c.me);
router.put('/me', protect, c.updateMe);
router.put('/password', protect, c.changePassword);
router.get('/history', protect, c.myHistory);

module.exports = router;
