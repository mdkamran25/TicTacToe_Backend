const Game = require('../models/Game');
const User = require('../models/User');

// POST /api/game/create-room
const createRoom = async (req, res) => {
  try {
    let roomCode;
    let attempts = 0;

    // Generate unique room code
    do {
      roomCode = Game.generateRoomCode();
      attempts++;
    } while ((await Game.findOne({ roomCode })) && attempts < 10);

    const game = await Game.create({
      roomCode,
      players: [
        {
          userId: req.user._id,
          name: req.user.name,
          symbol: 'X',
        },
      ],
      status: 'waiting',
    });

    res.status(201).json({
      success: true,
      roomCode: game.roomCode,
      gameId: game._id,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// POST /api/game/join-room
const joinRoom = async (req, res) => {
  try {
    const { roomCode } = req.body;

    const game = await Game.findOne({ roomCode: roomCode.toUpperCase() });

    if (!game) {
      return res.status(404).json({ success: false, message: 'Room not found' });
    }

    if (game.status !== 'waiting') {
      if (game.status === 'active') {
        return res.status(400).json({ success: false, message: 'Game already in progress' });
      }
      return res.status(400).json({ success: false, message: 'Room is no longer available' });
    }

    if (game.players.length >= 2) {
      return res.status(400).json({ success: false, message: 'Room is full' });
    }

    // Check if user is already in the room
    const alreadyInRoom = game.players.some(
      (p) => p.userId.toString() === req.user._id.toString()
    );
    if (alreadyInRoom) {
      return res.json({ success: true, roomCode: game.roomCode, gameId: game._id });
    }

    game.players.push({
      userId: req.user._id,
      name: req.user.name,
      symbol: 'O',
    });

    await game.save();

    res.json({
      success: true,
      roomCode: game.roomCode,
      gameId: game._id,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/game/:roomCode
const getGame = async (req, res) => {
  try {
    const game = await Game.findOne({ roomCode: req.params.roomCode.toUpperCase() })
      .populate('players.userId', 'name')
      .populate('winner', 'name');

    if (!game) {
      return res.status(404).json({ success: false, message: 'Game not found' });
    }

    res.json({ success: true, game });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/game/history
const getHistory = async (req, res) => {
  try {
    const games = await Game.find({
      'players.userId': req.user._id,
      status: { $in: ['completed', 'abandoned'] },
    })
      .populate('players.userId', 'name')
      .populate('winner', 'name')
      .sort({ updatedAt: -1 })
      .limit(20);

    res.json({ success: true, games });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { createRoom, joinRoom, getGame, getHistory };
