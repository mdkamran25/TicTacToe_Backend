// Winning combinations for Tic Tac Toe
const WIN_COMBINATIONS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8], // rows
  [0, 3, 6], [1, 4, 7], [2, 5, 8], // cols
  [0, 4, 8], [2, 4, 6],             // diagonals
];

/**
 * Check if a player has won
 * @param {string[]} board - Array of 9 cells ('X', 'O', or '')
 * @param {string} symbol - 'X' or 'O'
 * @returns {{ winner: string, cells: number[] } | null}
 */
const checkWinner = (board, symbol) => {
  for (const combo of WIN_COMBINATIONS) {
    if (combo.every((i) => board[i] === symbol)) {
      return { winner: symbol, cells: combo };
    }
  }
  return null;
};

/**
 * Check if the board is full (draw)
 */
const isDraw = (board) => board.every((cell) => cell !== '');

/**
 * Validate a move
 */
const isValidMove = (board, cellIndex) => {
  return cellIndex >= 0 && cellIndex < 9 && board[cellIndex] === '';
};

module.exports = { checkWinner, isDraw, isValidMove };
