const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const authController = require('../controllers/authController');

router.post('/auth/register', authController.register);
router.post('/auth/login', authController.login);
router.get('/auth/refresh-token', authController.refreshToken);
router.get('/auth/username-available', authController.usernameAvailable);
router.get('/auth/me', requireAuth, authController.me);

module.exports = router;
