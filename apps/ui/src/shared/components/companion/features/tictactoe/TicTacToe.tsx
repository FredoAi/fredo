import React, { useRef, useCallback, useState, useEffect } from 'react';
import { Box, Text, Button, VStack } from '@chakra-ui/react';
import { TicTacToeBoard } from './TicTacToeBoard';
import { useGameState, type CompanionTurnToken } from './useGameState';
import { adapterBridge } from '../../../../utils/adapterBridge';
import type { LlmMessage } from '../../../../../app/adapters/HostAdapter';
import './tictactoe.css';

const SYSTEM_PROMPT =
  'You are playing Tic-Tac-Toe as O. The board image shows the current state. ' +
  'Cells are numbered 0-8, left to right then top to bottom ' +
  '(row 0: cells 0,1,2 — row 1: cells 3,4,5 — row 2: cells 6,7,8). ' +
  'X is your opponent. Pick the best available empty cell. ' +
  'Reply with ONLY a single digit 0-8. No explanation, no other text.';

interface TicTacToeProps {
  onStreamingMessage: (msg: string | null) => void;
  onStartStreaming: () => void;
  onDoneStreaming: () => void;
  // #2854 ST-3 — terminal-outcome signal, fired exactly once per game on a
  // null -> terminal `winner` transition ('X' | 'O' | 'draw'). Optional so the
  // companion integration can land as its own step (ST-2).
  onOutcome?: (winner: 'X' | 'O' | 'draw') => void;
}

export const TicTacToe: React.FC<TicTacToeProps> = ({
  onStreamingMessage,
  onStartStreaming,
  onDoneStreaming,
  onOutcome,
}) => {
  const boardRef = useRef<HTMLDivElement>(null);
  const { board, currentTurn, winner, makePlayerMove, makeCompanionMove, reset } = useGameState();
  const [isCompanionThinking, setIsCompanionThinking] = useState(false);

  // Latest prop callbacks live in refs so the turn lifecycle callbacks and the
  // unmount cleanup effect ([] deps) never re-subscribe on a parent re-render.
  const onStreamingMessageRef = useRef(onStreamingMessage);
  const onStartStreamingRef = useRef(onStartStreaming);
  const onDoneStreamingRef = useRef(onDoneStreaming);
  onStreamingMessageRef.current = onStreamingMessage;
  onStartStreamingRef.current = onStartStreaming;
  onDoneStreamingRef.current = onDoneStreaming;

  // One monotonic turn sequence per accepted-X companion turn. Settling or
  // cancelling retires the sequence so a late async completion mutates nothing.
  const turnSeqRef = useRef(0);
  const delayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeTurnRef = useRef(false);

  // #2854 ST-3 — exactly one `onOutcome` per game. The effect depends only on
  // the primitive `winner` (no array `.length` / fresh object identity —
  // AGENTS.md #523): it re-arms when `reset()` returns `winner` to null (so a
  // reset never fires), the ref guard prevents a duplicate fire while a
  // terminal winner is held, and `onOutcome` is read from the same render that
  // changed `winner`, so it is always the current callback.
  const outcomeFiredRef = useRef(false);

  useEffect(() => {
    if (!winner) {
      outcomeFiredRef.current = false;
      return;
    }
    if (outcomeFiredRef.current) return;
    outcomeFiredRef.current = true;
    onOutcome?.(winner);
  }, [winner]);

  // Settle the active companion turn once: leave the thinking state and tell
  // the companion the response is done (exactly once per started turn).
  const settleActiveTurn = useCallback(() => {
    activeTurnRef.current = false;
    setIsCompanionThinking(false);
    onDoneStreamingRef.current();
  }, []);

  // Invalidate the in-flight turn: retire its sequence, clear any pending
  // pre-capture delay, and — if a turn was active — leave thinking + stream.
  const cancelActiveTurn = useCallback(() => {
    turnSeqRef.current += 1;
    if (delayTimerRef.current !== null) {
      clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    if (activeTurnRef.current) {
      settleActiveTurn();
    }
  }, [settleActiveTurn]);

  // Latest-prop callbacks are read via refs, so this cleanup has [] deps and
  // cancels a turn only on unmount (never on a parent re-render).
  useEffect(
    () => () => {
      cancelActiveTurn();
    },
    [],
  );

  const runCompanionTurn = useCallback(
    async (seq: number, token: CompanionTurnToken) => {
      let completed = false;

      // Settle-once: on every path (applied, stale, game-over, error) clear the
      // thinking state and call onDoneStreaming exactly once for this turn. A
      // completion whose sequence is no longer current mutates nothing.
      const completeTurn = (preferredIndex: number | null) => {
        if (completed) return;
        completed = true;
        if (turnSeqRef.current !== seq) return;
        // Retire the sequence before mutating so a duplicate completion is ignored.
        turnSeqRef.current += 1;
        makeCompanionMove(preferredIndex, token);
        if (activeTurnRef.current) {
          settleActiveTurn();
        }
      };

      if (turnSeqRef.current !== seq) return;

      let preferredIndex: number | null = null;
      try {
        if (!boardRef.current) {
          completeTurn(null);
          return;
        }
        // Compute physical screen coordinates of the board element.
        const rect = boardRef.current.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        const sx = Math.round((window.screenX + rect.left) * dpr);
        const sy = Math.round((window.screenY + rect.top) * dpr);
        const sw = Math.round(rect.width * dpr);
        const sh = Math.round(rect.height * dpr);

        const imageBase64 = await adapterBridge.invoke<string>('capture_screen_region', {
          x: sx,
          y: sy,
          width: sw,
          height: sh,
        });

        if (!imageBase64) throw new Error('capture_screen_region returned no data');
        // Cancelled / reset while awaiting the capture — mutate nothing.
        if (turnSeqRef.current !== seq) return;

        const messages: LlmMessage[] = [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: 'Look at the board and tell me your move (single digit 0-8).',
          },
        ];

        let accumulated = '';
        onStreamingMessageRef.current('');

        // Settle-once completion wrapper: tolerates a synchronous onDone
        // (DevAdapter) and a rejection (model/bridge failure).
        await new Promise<void>((resolve, reject) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve();
          };
          try {
            const result = adapterBridge.llmChatWithImage(
              messages,
              imageBase64,
              (tokenChunk) => {
                accumulated += tokenChunk;
                if (turnSeqRef.current === seq) {
                  onStreamingMessageRef.current(accumulated);
                }
              },
              finish,
            );
            result.then(undefined, (err) => {
              if (done) return;
              done = true;
              reject(err);
            });
          } catch (err) {
            if (!done) {
              done = true;
              reject(err);
            }
          }
        });

        if (turnSeqRef.current !== seq) return;

        // Parse the first decimal digit in the model's response as the
        // PREFERRED cell; legality is resolved against the live board by the hook.
        const match = accumulated.match(/\d/);
        if (match) preferredIndex = parseInt(match[0], 10);
        completeTurn(preferredIndex);
      } catch (err) {
        console.error('[TicTacToe] companion move error:', err);
        if (turnSeqRef.current === seq) {
          onStreamingMessageRef.current('(error — playing first empty legal cell)');
        }
        completeTurn(null);
      }
    },
    [makeCompanionMove, settleActiveTurn],
  );

  const handleCellClick = useCallback(
    (index: number) => {
      // Rejected against the live hook state (occupied cell, non-X turn, winner,
      // or a companion turn in flight — currentTurn is 'O' then).
      const result = makePlayerMove(index);
      if (!result.accepted || !result.companionToken) return;

      const seq = turnSeqRef.current + 1;
      turnSeqRef.current = seq;
      activeTurnRef.current = true;

      // Enter the thinking state immediately (same turn, NOT after the delay).
      setIsCompanionThinking(true);
      onStartStreamingRef.current();
      onStreamingMessageRef.current('🤔 Analyzing board...');

      if (delayTimerRef.current !== null) {
        clearTimeout(delayTimerRef.current);
        delayTimerRef.current = null;
      }
      // Wait one frame so React re-renders the X before taking the screenshot.
      delayTimerRef.current = setTimeout(() => {
        delayTimerRef.current = null;
        void runCompanionTurn(seq, result.companionToken as CompanionTurnToken);
      }, 200);
    },
    [makePlayerMove, runCompanionTurn],
  );

  const handlePlayAgain = useCallback(() => {
    cancelActiveTurn();
    reset();
  }, [cancelActiveTurn, reset]);

  const statusText = winner
    ? winner === 'draw'
      ? "It's a draw!"
      : winner === 'X'
        ? 'You win! 🎉'
        : 'Companion wins!'
    : isCompanionThinking
      ? 'Companion is thinking…'
      : currentTurn === 'X'
        ? 'Your turn (X)'
        : "Companion's turn (O)";

  return (
    <VStack gap={2} align="center" className="tictactoe-container">
      <Text fontSize="xs" fontWeight="semibold" color="whiteAlpha.800" textAlign="center">
        {statusText}
      </Text>
      <TicTacToeBoard
        ref={boardRef}
        board={board}
        onCellClick={handleCellClick}
        disabled={isCompanionThinking || currentTurn !== 'X' || !!winner}
      />
      {winner && (
        <Button size="xs" onClick={handlePlayAgain} variant="outline" color="whiteAlpha.700" borderColor="whiteAlpha.300" _hover={{ bg: 'whiteAlpha.100', borderColor: 'whiteAlpha.500', color: 'white' }}>
          Play again
        </Button>
      )}
    </VStack>
  );
};
