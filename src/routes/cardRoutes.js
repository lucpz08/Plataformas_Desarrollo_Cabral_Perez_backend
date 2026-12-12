const express = require('express');
const router = express.Router();

const cardController = require('../controllers/cardController');

router.get('/cards', cardController.index);
router.get('/cards/sets', cardController.sets);
router.get('/cards/:ID', cardController.show);
router.get('/cards/:ID/market', cardController.market);

module.exports = router;
