const express = require('express');
const { getProfile, getLeaderboard } = require('../controllers/userController');
const { protect } = require('../middleware/auth');
const router = express.Router();

router.get('/profile', protect, getProfile);
router.get('/leaderboard', protect, getLeaderboard);

module.exports = router;
