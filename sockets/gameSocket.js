const Game = require('../models/Game');
const User = require('../models/User');
const { verifySocketToken } = require('../middleware/auth');
const { checkWinner, isDraw, isValidMove } = require('../utils/gameLogic');

// Active timers: roomCode -> { timer, timeLeft, currentTurn }
const activeTimers = {};

const startTurnTimer = (io, roomCode, currentTurn, timeLeft = 60) => {
  // Clear any existing timer
  if (activeTimers[roomCode]) {
    clearInterval(activeTimers[roomCode].interval);
  }

  activeTimers[roomCode] = { timeLeft, currentTurn };

  const interval = setInterval(async () => {
    activeTimers[roomCode].timeLeft--;

    io.to(roomCode).emit('timer_update', {
      timeLeft: activeTimers[roomCode].timeLeft,
      currentTurn,
    });

    if (activeTimers[roomCode].timeLeft <= 0) {
      clearInterval(interval);
      delete activeTimers[roomCode];

      // Time's up — the player who timed out loses
      try {
        const game = await Game.findOne({ roomCode });
        if (!game || game.status !== 'active') return;

        const loserSymbol = currentTurn;
        const winnerSymbol = loserSymbol === 'X' ? 'O' : 'X';
        const winner = game.players.find((p) => p.symbol === winnerSymbol);
        const loser = game.players.find((p) => p.symbol === loserSymbol);

        game.status = 'completed';
        game.winnerSymbol = winnerSymbol;
        game.winner = winner?.userId;
        await game.save();

        // Update stats
        if (winner) await User.findByIdAndUpdate(winner.userId, { $inc: { 'stats.wins': 1, 'stats.gamesPlayed': 1 } });
        if (loser) await User.findByIdAndUpdate(loser.userId, { $inc: { 'stats.losses': 1, 'stats.gamesPlayed': 1 } });

        io.to(roomCode).emit('game_over', {
          winnerSymbol,
          winnerId: winner?.userId,
          winnerName: winner?.name,
          reason: 'timeout',
          board: game.board,
        });
      } catch (err) {
        console.error('Timer end error:', err);
      }
    }
  }, 1000);

  activeTimers[roomCode].interval = interval;
};

const stopTimer = (roomCode) => {
  if (activeTimers[roomCode]) {
    clearInterval(activeTimers[roomCode].interval);
    delete activeTimers[roomCode];
  }
};

const setupSocketHandlers = (io) => {
  // Auth middleware for socket connections
  io.use((socket, next) => {
    const token = socket.handshake.auth.token;
    const user = verifySocketToken(token);
    if (!user) return next(new Error('Authentication failed'));
    socket.userId = user.id;
    next();
  });

  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id} (user: ${socket.userId})`);

    // Join a room
    socket.on('join_room', async ({ roomCode }) => {
      try {
        const game = await Game.findOne({ roomCode: roomCode.toUpperCase() });
        if (!game) return socket.emit('error', { message: 'Room not found' });

        // Check user is a player
        const player = game.players.find(
          (p) => p.userId.toString() === socket.userId
        );
        if (!player) return socket.emit('error', { message: 'You are not in this room' });

        // Update socket ID
        player.socketId = socket.id;
        await game.save();

        socket.join(roomCode);
        socket.roomCode = roomCode;
        socket.symbol = player.symbol;

        socket.emit('room_joined', {
          roomCode,
          symbol: player.symbol,
          game: {
            board: game.board,
            currentTurn: game.currentTurn,
            status: game.status,
            players: game.players.map((p) => ({ name: p.name, symbol: p.symbol })),
          },
        });

        // If 2 players are connected, start the game
        const connectedPlayers = game.players.filter((p) => p.socketId);
        if (game.players.length === 2 && game.status === 'waiting') {
          game.status = 'active';
          await game.save();

          io.to(roomCode).emit('game_started', {
            players: game.players.map((p) => ({ name: p.name, symbol: p.symbol })),
            currentTurn: game.currentTurn,
            board: game.board,
          });

          startTurnTimer(io, roomCode, game.currentTurn);
        } else if (game.players.length === 2 && game.status === 'active') {
          // Reconnection: notify the room
          io.to(roomCode).emit('player_joined', {
            name: player.name,
            symbol: player.symbol,
          });
        } else {
          // First player waiting
          io.to(roomCode).emit('player_joined', {
            name: player.name,
            symbol: player.symbol,
          });
        }
      } catch (err) {
        socket.emit('error', { message: 'Failed to join room' });
        console.error('join_room error:', err);
      }
    });

    // Player makes a move
    socket.on('player_move', async ({ roomCode, cellIndex }) => {
      try {
        const game = await Game.findOne({ roomCode: roomCode.toUpperCase() });
        if (!game || game.status !== 'active') {
          return socket.emit('error', { message: 'Game not active' });
        }

        const player = game.players.find(
          (p) => p.userId.toString() === socket.userId
        );
        if (!player) return socket.emit('error', { message: 'Player not found' });

        // Validate it's this player's turn
        if (game.currentTurn !== player.symbol) {
          return socket.emit('error', { message: 'Not your turn' });
        }

        // Validate move
        if (!isValidMove(game.board, cellIndex)) {
          return socket.emit('error', { message: 'Invalid move' });
        }

        // Apply move
        game.board[cellIndex] = player.symbol;
        game.markModified('board');

        // Check for winner
        const result = checkWinner(game.board, player.symbol);
        if (result) {
          stopTimer(roomCode);
          game.status = 'completed';
          game.winnerSymbol = player.symbol;
          game.winner = player.userId;
          game.winningCells = result.cells;
          await game.save();

          // Update stats
          const loser = game.players.find((p) => p.symbol !== player.symbol);
          await User.findByIdAndUpdate(player.userId, { $inc: { 'stats.wins': 1, 'stats.gamesPlayed': 1 } });
          if (loser) await User.findByIdAndUpdate(loser.userId, { $inc: { 'stats.losses': 1, 'stats.gamesPlayed': 1 } });

          io.to(roomCode).emit('move_updated', {
            board: game.board,
            cellIndex,
            symbol: player.symbol,
          });
          return io.to(roomCode).emit('game_over', {
            winnerSymbol: player.symbol,
            winnerId: player.userId,
            winnerName: player.name,
            winningCells: result.cells,
            board: game.board,
            reason: 'win',
          });
        }

        // Check for draw
        if (isDraw(game.board)) {
          stopTimer(roomCode);
          game.status = 'completed';
          game.winnerSymbol = 'draw';
          await game.save();

          // Update stats for both
          for (const p of game.players) {
            await User.findByIdAndUpdate(p.userId, { $inc: { 'stats.draws': 1, 'stats.gamesPlayed': 1 } });
          }

          io.to(roomCode).emit('move_updated', {
            board: game.board,
            cellIndex,
            symbol: player.symbol,
          });
          return io.to(roomCode).emit('game_over', {
            winnerSymbol: 'draw',
            board: game.board,
            reason: 'draw',
          });
        }

        // Switch turn
        game.currentTurn = player.symbol === 'X' ? 'O' : 'X';
        await game.save();

        io.to(roomCode).emit('move_updated', {
          board: game.board,
          cellIndex,
          symbol: player.symbol,
          currentTurn: game.currentTurn,
        });

        // Restart timer for next player
        startTurnTimer(io, roomCode, game.currentTurn);
      } catch (err) {
        socket.emit('error', { message: 'Move failed' });
        console.error('player_move error:', err);
      }
    });

    // Player requests a restart
    socket.on('restart_game', async ({ roomCode }) => {
      try {
        const game = await Game.findOne({ roomCode: roomCode.toUpperCase() });
        if (!game) return;

        // Reset the game
        game.board = Array(9).fill('');
        game.currentTurn = 'X';
        game.status = 'active';
        game.winner = null;
        game.winnerSymbol = null;
        game.winningCells = [];
        await game.save();

        io.to(roomCode).emit('game_restarted', {
          board: game.board,
          currentTurn: game.currentTurn,
        });

        startTurnTimer(io, roomCode, game.currentTurn);
      } catch (err) {
        console.error('restart_game error:', err);
      }
    });

    // Player leaves the game
    socket.on('leave_game', async ({ roomCode }) => {
      handlePlayerLeave(socket, io, roomCode);
    });

    // Handle disconnect
    socket.on('disconnect', async () => {
      if (socket.roomCode) {
        handlePlayerLeave(socket, io, socket.roomCode);
      }
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });
};

const handlePlayerLeave = async (socket, io, roomCode) => {
  try {
    const game = await Game.findOne({ roomCode: roomCode.toUpperCase() });
    if (!game || game.status === 'completed' || game.status === 'abandoned') return;

    const leavingPlayer = game.players.find(
      (p) => p.userId.toString() === socket.userId
    );
    if (!leavingPlayer) return;

    // Clear socket ID
    leavingPlayer.socketId = null;

    if (game.status === 'active') {
      stopTimer(roomCode);
      game.status = 'abandoned';

      // The remaining player wins
      const remainingPlayer = game.players.find(
        (p) => p.userId.toString() !== socket.userId
      );

      if (remainingPlayer) {
        game.winner = remainingPlayer.userId;
        game.winnerSymbol = remainingPlayer.symbol;
        await User.findByIdAndUpdate(remainingPlayer.userId, {
          $inc: { 'stats.wins': 1, 'stats.gamesPlayed': 1 },
        });
      }
      await User.findByIdAndUpdate(leavingPlayer.userId, {
        $inc: { 'stats.abandoned': 1, 'stats.gamesPlayed': 1 },
      });
    }

    await game.save();

    socket.to(roomCode).emit('player_left', {
      name: leavingPlayer.name,
      symbol: leavingPlayer.symbol,
    });

    socket.leave(roomCode);
  } catch (err) {
    console.error('handlePlayerLeave error:', err);
  }
};

module.exports = setupSocketHandlers;
