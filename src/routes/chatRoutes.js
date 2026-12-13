const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const chatController = require('../controllers/chatController');

router.use('/chats', requireAuth);

router.get('/chats', chatController.index);
router.get('/chats/unread-count', chatController.unreadCount);
router.get('/chats/contacts', chatController.contacts);
router.post('/chats', chatController.store);
router.get('/chats/:ID', chatController.show);
router.patch('/chats/:ID/read', chatController.markAsRead);
router.post('/chats/:ID/messages', chatController.send);

module.exports = router;
