const express = require('express');
const { createRoom, joinRoom, getGame, getHistory } = require('../controllers/gameController');
const { protect } = require('../middleware/auth');
const router = express.Router();

router.post('/create-room', protect, createRoom);
router.post('/join-room', protect, joinRoom);
router.get('/history', protect, getHistory);
router.get('/:roomCode', protect, getGame);

module.exports = router;
