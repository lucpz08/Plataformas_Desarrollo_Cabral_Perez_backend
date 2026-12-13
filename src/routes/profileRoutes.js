const express = require('express');
const router = express.Router();
const { optionalAuth, requireAuth } = require('../middleware/auth');

const profileController = require('../controllers/profileController');

router.get('/users/me/claims', requireAuth, profileController.myClaims);
router.put('/users/me', requireAuth, profileController.update);
router.patch('/users/me/password', requireAuth, profileController.changePassword);
router.get('/users/:ID/profile', optionalAuth, profileController.show);

module.exports = router;
