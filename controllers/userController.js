const User = require('../models/User');
const Game = require('../models/Game');

// GET /api/user/profile
const getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.user._id);
    res.json({
      success: true,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        stats: user.stats,
        createdAt: user.createdAt,
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// GET /api/user/leaderboard
const getLeaderboard = async (req, res) => {
  try {
    const users = await User.find({})
      .select('name stats')
      .sort({ 'stats.wins': -1 })
      .limit(10);
    res.json({ success: true, leaderboard: users });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { getProfile, getLeaderboard };
