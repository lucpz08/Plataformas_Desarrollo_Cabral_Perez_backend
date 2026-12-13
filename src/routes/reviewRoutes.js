const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const reviewController = require('../controllers/reviewController');

router.get('/reviews/pending', requireAuth, reviewController.pending);
router.get('/claims/:ID/feedback', requireAuth, reviewController.feedback);
router.post('/claims/:ID/reviews', requireAuth, reviewController.store);

module.exports = router;
