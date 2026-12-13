const express = require('express');
const router = express.Router();
const { requireAdmin, requireAuth } = require('../middleware/auth');

const adminDashboardController = require('../controllers/adminDashboardController');
const adminUserController = require('../controllers/adminUserController');
const moderationController = require('../controllers/moderationController');

router.use(['/admin/dashboard', '/admin/users', '/admin/moderation'], requireAuth, requireAdmin);

router.get('/admin/dashboard', adminDashboardController.show);

router.get('/admin/users', adminUserController.index);
router.get('/admin/users/counts', adminUserController.counts);
router.post('/admin/users', adminUserController.store);
router.put('/admin/users/:ID', adminUserController.update);
router.patch('/admin/users/:ID/role', adminUserController.setRole);
router.patch('/admin/users/:ID/suspend', adminUserController.suspend);
router.patch('/admin/users/:ID/reactivate', adminUserController.reactivate);
router.delete('/admin/users/:ID', adminUserController.destroy);

router.get('/admin/moderation/counts', moderationController.counts);
router.get('/admin/moderation/verifications', moderationController.verifications);
router.patch('/admin/moderation/verifications/:ID/approve', moderationController.approveVerification);
router.patch('/admin/moderation/verifications/:ID/reject', moderationController.rejectVerification);
router.get('/admin/moderation/reports', moderationController.reports);
router.patch('/admin/moderation/listings/:ID/dismiss-reports', moderationController.dismissReports);
router.patch('/admin/moderation/listings/:ID/take-down', moderationController.takeDown);
router.get('/admin/moderation/listings', moderationController.listings);
router.get('/admin/moderation/stale-reservations', moderationController.staleReservations);
router.patch('/admin/moderation/claims/:ID/release', moderationController.releaseReservation);

module.exports = router;
