const express = require('express');
const router = express.Router();
const { requireAuth } = require('../middleware/auth');

const collectionController = require('../controllers/collectionController');

router.use('/collection', requireAuth);

router.get('/collection', collectionController.index);
router.get('/collection/stats', collectionController.stats);
router.get('/collection/valuation', collectionController.valuation);
router.post('/collection', collectionController.store);
router.delete('/collection', collectionController.removeMany);
router.patch('/collection/:ID/verification', collectionController.requestVerification);

module.exports = router;
