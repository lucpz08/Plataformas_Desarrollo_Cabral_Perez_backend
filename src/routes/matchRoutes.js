const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const matchController = require('../controllers/matchController');

router.get('/matches', requireAuth, matchController.index);
router.get('/matches/count', requireAuth, matchController.count);

module.exports = router;
