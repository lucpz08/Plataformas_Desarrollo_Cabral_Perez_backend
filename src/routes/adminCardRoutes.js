const express = require('express');
const router = express.Router();
const { requireAuth, requireAdmin } = require('../middleware/auth');

const adminCardController = require('../controllers/adminCardController');

router.use('/admin/cards', requireAuth, requireAdmin);

router.get('/admin/cards', adminCardController.index);
router.get('/admin/cards/stats', adminCardController.stats);
router.post('/admin/cards', adminCardController.store);
router.post('/admin/cards/adjust-prices', adminCardController.adjustPrices);
router.put('/admin/cards/:ID', adminCardController.update);
router.patch('/admin/cards/:ID/active', adminCardController.setActive);
router.delete('/admin/cards/:ID', adminCardController.destroy);

module.exports = router;
