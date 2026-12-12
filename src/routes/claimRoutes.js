const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const claimController = require('../controllers/claimController');

router.post('/listings/:ID/claim', requireAuth, claimController.store);
router.patch('/claims/:ID/cancel', requireAuth, claimController.cancel);
router.patch('/claims/:ID/complete', requireAuth, claimController.complete);

module.exports = router;
