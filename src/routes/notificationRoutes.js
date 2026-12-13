const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const notificationController = require('../controllers/notificationController');

router.get('/notifications', requireAuth, notificationController.index);
router.patch('/notifications/seen', requireAuth, notificationController.markSeen);

module.exports = router;
