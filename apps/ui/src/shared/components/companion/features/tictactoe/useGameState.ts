import { useState, useCallback, useRef } from 'react';

export type Player = 'X' | 'O';
export type Cell = Player | null;
export type Board = [Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell, Cell];

export interface GameState {
  board: Board;
  currentTurn: Player;
  winner: Player | 'draw' | null;
  gameId: number;
  moveSeq: number;
}

export interface CompanionTurnToken {
  gameId: number;
  moveSeq: number;
}

export interface PlayerMoveResult {
  accepted: boolean;
  companionToken: CompanionTurnToken | null;
}

export type CompanionMoveRejection = 'stale' | 'not-companion-turn' | 'game-over';

export interface CompanionMoveResult {
  applied: boolean;
  cell: number | null;
  winner: Player | 'draw' | null;
  reason: CompanionMoveRejection | null;
}

const WINNING_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

function checkWinner(board: Board): Player | 'draw' | null {
  for (const [a, b, c] of WINNING_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a] as Player;
    }
  }
  if (board.every((c) => c !== null)) return 'draw';
  return null;
}

/** Pure legality resolver: preferredIndex when it is an integer 0..8 on an empty cell,
 *  else the first empty cell in index order, else null (board full). */
export function resolveLegalCompanionCell(
  board: Board,
  preferredIndex: number | null,
): number | null {
  if (
    preferredIndex !== null &&
    Number.isInteger(preferredIndex) &&
    preferredIndex >= 0 &&
    preferredIndex <= 8 &&
    board[preferredIndex] === null
  ) {
    return preferredIndex;
  }
  for (let index = 0; index < board.length; index += 1) {
    if (board[index] === null) return index;
  }
  return null;
}

function createInitialState(gameId: number): GameState {
  return {
    board: Array(9).fill(null) as Board,
    currentTurn: 'X',
    winner: null,
    gameId,
    moveSeq: 0,
  };
}

export function useGameState(): {
  board: Board;
  currentTurn: Player;
  winner: Player | 'draw' | null;
  getState: () => GameState;
  makePlayerMove: (index: number) => PlayerMoveResult;
  makeCompanionMove(preferredIndex: number | null, token: CompanionTurnToken): CompanionMoveResult;
  /**
   * Transitional one-argument form kept while TicTacToe.tsx (ST-2) still calls
   * makeCompanionMove(index). It performs the same live-state legality check and
   * legal-cell resolution; only the token-staleness check is skipped because no
   * token was supplied.
   */
  makeCompanionMove(preferredIndex: number | null): CompanionMoveResult;
  reset: () => void;
} {
  const [state, setState] = useState<GameState>(() => createInitialState(0));
  // Ref-backed synchronous live snapshot: every transition reads stateRef.current,
  // so rapid/serialised calls never observe a stale render closure.
  const stateRef = useRef<GameState>(state);

  const commit = useCallback((next: GameState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const getState = useCallback((): GameState => stateRef.current, []);

  const makePlayerMove = useCallback(
    (index: number): PlayerMoveResult => {
      const current = stateRef.current;
      if (current.currentTurn !== 'X' || current.winner !== null) {
        return { accepted: false, companionToken: null };
      }
      if (!Number.isInteger(index) || index < 0 || index > 8) {
        return { accepted: false, companionToken: null };
      }
      if (current.board[index] !== null) {
        return { accepted: false, companionToken: null };
      }

      const nextBoard = [...current.board] as Board;
      nextBoard[index] = 'X';
      const moveSeq = current.moveSeq + 1;
      const winner = checkWinner(nextBoard);
      commit({
        board: nextBoard,
        currentTurn: winner === null ? 'O' : current.currentTurn,
        winner,
        gameId: current.gameId,
        moveSeq,
      });

      return {
        accepted: true,
        companionToken: winner === null ? { gameId: current.gameId, moveSeq } : null,
      };
    },
    [commit],
  );

  const makeCompanionMove = useCallback(
    (preferredIndex: number | null, token?: CompanionTurnToken): CompanionMoveResult => {
      const current = stateRef.current;

      if (token !== undefined) {
        if (token.gameId !== current.gameId || token.moveSeq !== current.moveSeq) {
          return { applied: false, cell: null, winner: current.winner, reason: 'stale' };
        }
      }
      if (current.winner !== null) {
        return { applied: false, cell: null, winner: current.winner, reason: 'game-over' };
      }
      if (current.currentTurn !== 'O') {
        return {
          applied: false,
          cell: null,
          winner: current.winner,
          reason: 'not-companion-turn',
        };
      }

      const cell = resolveLegalCompanionCell(current.board, preferredIndex);
      if (cell === null) {
        return { applied: false, cell: null, winner: current.winner, reason: 'game-over' };
      }

      const nextBoard = [...current.board] as Board;
      nextBoard[cell] = 'O';
      const moveSeq = current.moveSeq + 1;
      const winner = checkWinner(nextBoard);
      commit({
        board: nextBoard,
        currentTurn: winner === null ? 'X' : current.currentTurn,
        winner,
        gameId: current.gameId,
        moveSeq,
      });

      return { applied: true, cell, winner, reason: null };
    },
    [commit],
  );

  const reset = useCallback(() => {
    commit(createInitialState(stateRef.current.gameId + 1));
  }, [commit]);

  return {
    board: state.board,
    currentTurn: state.currentTurn,
    winner: state.winner,
    getState,
    makePlayerMove,
    makeCompanionMove,
    reset,
  };
}
