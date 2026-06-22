const mongoose = require('mongoose');

const gameSchema = new mongoose.Schema(
  {
    roomCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
    },
    players: [
      {
        userId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'User',
          required: true,
        },
        name: String,
        symbol: {
          type: String,
          enum: ['X', 'O'],
          required: true,
        },
        socketId: String,
      },
    ],
    board: {
      type: [String],
      default: Array(9).fill(''),
    },
    currentTurn: {
      type: String,
      enum: ['X', 'O'],
      default: 'X',
    },
    status: {
      type: String,
      enum: ['waiting', 'active', 'completed', 'abandoned'],
      default: 'waiting',
    },
    winner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    winnerSymbol: {
      type: String,
      enum: ['X', 'O', 'draw', null],
      default: null,
    },
    winningCells: {
      type: [Number],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// Generate a short room code
gameSchema.statics.generateRoomCode = function () {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
};

module.exports = mongoose.model('Game', gameSchema);
