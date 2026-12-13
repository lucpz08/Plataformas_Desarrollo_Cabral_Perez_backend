const express = require('express');
const router = express.Router();
const { optionalAuth, requireAuth } = require('../middleware/auth');

const listingController = require('../controllers/listingController');
const reportController = require('../controllers/reportController');

router.get('/listings', listingController.index);
router.get('/listings/summary', listingController.summary);
router.get('/listings/my-wanted', requireAuth, listingController.myWanted);
router.post('/listings/bulk', requireAuth, listingController.publishFromCollection);
router.post('/listings/wanted', requireAuth, listingController.createWanted);
router.get('/listings/:ID', optionalAuth, listingController.show);
router.put('/listings/:ID', requireAuth, listingController.update);
router.patch('/listings/:ID/close', requireAuth, listingController.close);
router.post('/listings/:ID/reports', requireAuth, reportController.store);

module.exports = router;
