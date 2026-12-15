/**
 * TD-1 — deterministic jsdom gameplay suite for the real `TicTacToe` component.
 *
 * Issue #3462: renders the REAL component + REAL `useGameState` hook under jsdom
 * (no mock of either) through the shipped decision seams
 * `adapterBridge.setLlmChatWithImage` and `adapterBridge.setInvoke`
 * (`capture_screen_region`), and asserts the QA Plan's legal-move arm for every
 * AC3 failure class: the companion always places a legal O on an empty cell
 * resolved from the authoritative live board, and the game never settles on the
 * retired `Companion's turn (O)` label.
 *
 * The pre-fix defect world: a decision naming the just-played cell 0 was
 * accepted by a stale `board` closure and silently dropped, leaving `currentTurn`
 * at 'O' and the board disabled forever. Every row below fails if that reading
 * returns.
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, cleanup, fireEvent } from '@testing-library/react';

import { renderWithChakra } from '@/shared/test-utils/renderWithChakra';
import { adapterBridge } from '@/shared/utils/adapterBridge';
import { TicTacToe } from '../TicTacToe';

interface GameHarness {
  container: HTMLElement;
  unmount: () => void;
  onStreamingMessage: ReturnType<typeof vi.fn>;
  onStartStreaming: ReturnType<typeof vi.fn>;
  onDoneStreaming: ReturnType<typeof vi.fn>;
  onOutcome: ReturnType<typeof vi.fn>;
}

function renderGame(): GameHarness {
  const onStreamingMessage = vi.fn();
  const onStartStreaming = vi.fn();
  const onDoneStreaming = vi.fn();
  const onOutcome = vi.fn();
  const view = renderWithChakra(
    <TicTacToe
      onStreamingMessage={onStreamingMessage}
      onStartStreaming={onStartStreaming}
      onDoneStreaming={onDoneStreaming}
      onOutcome={onOutcome}
    />,
  );
  vi.useFakeTimers();
  return {
    container: view.container,
    unmount: view.unmount,
    onStreamingMessage,
    onStartStreaming,
    onDoneStreaming,
    onOutcome,
  };
}

/** The 9 board cells — the only 56×56 divs inside the game container. */
function cells(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>('.tictactoe-container div')).filter(
    (el) => {
      const cs = getComputedStyle(el);
      return cs.width === '56px' && cs.height === '56px';
    },
  );
}

function marks(container: HTMLElement): string[] {
  return cells(container).map((c) => (c.textContent ?? '').trim());
}

function statusText(container: HTMLElement): string {
  const p = container.querySelector('.tictactoe-container p');
  return (p?.textContent ?? '').trim();
}

function playAgainButton(container: HTMLElement): HTMLButtonElement | null {
  const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
  return buttons.find((b) => (b.textContent ?? '').trim() === 'Play again') ?? null;
}

function clickCell(container: HTMLElement, index: number): void {
  const target = cells(container)[index];
  expect(target).toBeDefined();
  act(() => {
    fireEvent.click(target);
  });
}

async function flushMicrotasks(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function advanceDelay(ms = 200): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
  await flushMicrotasks();
}

/** Click X and settle the companion turn (decision + 200 ms pre-capture delay). */
async function playTurn(container: HTMLElement, index: number): Promise<void> {
  clickCell(container, index);
  await advanceDelay();
}

/** Script the companion decision: one token chunk then onDone. */
function scriptDecision(text: string): void {
  adapterBridge.setLlmChatWithImage(async (_messages, _image, onToken, onDone) => {
    if (text) onToken(text);
    onDone();
  });
}

/** Script a queue of decisions (one per companion turn). */
function scriptDecisionQueue(decisions: string[]): void {
  const queue = [...decisions];
  adapterBridge.setLlmChatWithImage(async (_messages, _image, onToken, onDone) => {
    const text = queue.shift() ?? '';
    if (text) onToken(text);
    onDone();
  });
}

function scriptCaptureOk(): void {
  adapterBridge.setInvoke(async (command: string) => {
    if (command === 'capture_screen_region') return 'data:image/png;base64,AAAA';
    return undefined;
  });
}

function expectNoWedge(container: HTMLElement): void {
  expect(statusText(container)).not.toBe("Companion's turn (O)");
}

function expectOnlyLegalMark(container: HTMLElement, xIndex: number, oIndex: number): void {
  const b = marks(container);
  expect(b).toHaveLength(9);
  expect(b[xIndex]).toBe('X');
  expect(b[oIndex]).toBe('O');
  const occupied = b.map((m, i) => (m ? i : -1)).filter((i) => i !== -1);
  expect(occupied).toEqual([xIndex, oIndex].sort((a, b2) => a - b2));
}

function expectNoUncaught(errSpy: ReturnType<typeof vi.spyOn>): void {
  const messages = errSpy.mock.calls.map((c) => String(c[0]));
  expect(messages.some((m) => /Uncaught|Unhandled/.test(m))).toBe(false);
}

let consoleError: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  scriptCaptureOk();
  scriptDecision('4');
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('TicTacToe gameplay (TD-1)', () => {
  describe('AC1/R1 — a legal companion O is placed and the turn returns', () => {
    it('places O on an empty cell when the decision names the just-played cell 0 (R6 scenario)', async () => {
      scriptDecision('0');
      const { container, onStartStreaming, onDoneStreaming } = renderGame();

      expect(statusText(container)).toBe('Your turn (X)');
      await playTurn(container, 0);

      // X at 0; decision '0' is occupied -> live board resolves the first empty cell (1).
      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onStartStreaming).toHaveBeenCalledTimes(1);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });

    it('uses a legal in-range preferred cell as given', async () => {
      scriptDecision('0');
      const { container } = renderGame();

      await playTurn(container, 4);

      expectOnlyLegalMark(container, 4, 0);
      expect(statusText(container)).toBe('Your turn (X)');
    });

    it('returns the board to interactive so the next X is accepted', async () => {
      scriptDecisionQueue(['4', '0']);
      const { container } = renderGame();

      await playTurn(container, 0);
      expect(marks(container)).toEqual(['X', '', '', '', 'O', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');

      // Second X accepted; decision '0' is now occupied by X -> first empty cell is 1.
      await playTurn(container, 2);
      const b = marks(container);
      expect(b[0]).toBe('X');
      expect(b[2]).toBe('X');
      expect(b[4]).toBe('O');
      expect(b.filter((m) => m === 'O')).toHaveLength(2);
      expect(statusText(container)).toBe('Your turn (X)');
    });
  });

  describe('AC2/R2 — thinking state is immediate and no settled O-turn wedge remains', () => {
    it('enters thinking immediately (same turn), disables the board, then settles once on release', async () => {
      let releaseOnDone: (() => void) | null = null;
      adapterBridge.setLlmChatWithImage((_messages, _image, onToken, onDone) => {
        onToken('2');
        releaseOnDone = onDone;
        return new Promise<void>(() => {});
      });
      const { container, onStartStreaming, onDoneStreaming, onStreamingMessage } = renderGame();

      clickCell(container, 0);
      // Same turn — BEFORE the 200 ms pre-capture delay.
      expect(statusText(container)).toBe('Companion is thinking…');
      expect(statusText(container)).not.toBe("Companion's turn (O)");
      expect(onStartStreaming).toHaveBeenCalledTimes(1);
      expect(onStreamingMessage).toHaveBeenCalledWith('🤔 Analyzing board...');
      expect(onDoneStreaming).not.toHaveBeenCalled();

      // Board disabled while thinking: another click places no X and starts no second turn.
      clickCell(container, 4);
      expect(marks(container)).toEqual(['X', '', '', '', '', '', '', '', '']);
      expect(onStartStreaming).toHaveBeenCalledTimes(1);

      await advanceDelay(200);
      // Decision held: still thinking, still disabled, not wedged.
      expect(statusText(container)).toBe('Companion is thinking…');
      clickCell(container, 4);
      expect(marks(container)).toEqual(['X', '', '', '', '', '', '', '', '']);
      expect(onDoneStreaming).not.toHaveBeenCalled();

      await act(async () => {
        releaseOnDone?.();
      });
      await flushMicrotasks();

      expectOnlyLegalMark(container, 0, 2);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);

      // Board interactive again: the next X is accepted and starts the next turn.
      clickCell(container, 4);
      expect(marks(container)[4]).toBe('X');
      expect(onStartStreaming).toHaveBeenCalledTimes(2);
    });
  });

  describe('AC3/R3 — invalid or failed decisions still place a legal O (legal-move arm)', () => {
    it('R3-A: an occupied O cell decision falls back to a legal empty cell', async () => {
      scriptDecisionQueue(['1', '1']);
      const { container, onStartStreaming, onDoneStreaming } = renderGame();

      await playTurn(container, 0); // X 0, decision '1' -> O 1
      expect(marks(container)).toEqual(['X', 'O', '', '', '', '', '', '', '']);

      await playTurn(container, 2); // X 2, decision '1' is O-occupied -> first empty 3
      const b = marks(container);
      expect(b[0]).toBe('X');
      expect(b[1]).toBe('O');
      expect(b[2]).toBe('X');
      expect(b[3]).toBe('O');
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onStartStreaming).toHaveBeenCalledTimes(2);
      expect(onDoneStreaming).toHaveBeenCalledTimes(2);
    });

    it.each([
      ['9', 1],
      ['42', 4],
      ['-1', 1],
      ['x3', 3],
      ['7', 7],
    ])('R3-B: out-of-range / multi-digit / embedded decision %j resolves a legal O at cell %d', async (decision, expectedCell) => {
      scriptDecision(decision);
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, expectedCell);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });

    it.each(['', 'center', '   ', '...', 'no idea'])('R3-C: malformed decision %j resolves a legal O on the first empty cell', async (decision) => {
      scriptDecision(decision);
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['rejection', 'reject'],
      ['undefined', 'undefined'],
      ['empty string', 'empty'],
    ])('R3-D: screen-capture failure (%s) still settles with a legal O', async (_label, mode) => {
      adapterBridge.setInvoke(async (command: string) => {
        if (command === 'capture_screen_region') {
          if (mode === 'reject') throw new Error('capture failed');
          if (mode === 'undefined') return undefined;
          return '';
        }
        return undefined;
      });
      scriptDecision('4');
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
      expect(container.textContent).not.toContain("couldn't move");
      expect(container.querySelector('button')).toBeNull();
      const errMessages = consoleError.mock.calls.map((c) => String(c[0]));
      expect(errMessages.some((m) => m.startsWith('[TicTacToe] companion move error:'))).toBe(true);
      expectNoUncaught(consoleError);
    });

    it('R3-E: a model-call rejection settles with a legal O and is handled', async () => {
      adapterBridge.setLlmChatWithImage(async () => {
        throw new Error('model failed');
      });
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expectNoWedge(container);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
      expectNoUncaught(consoleError);
    });

    it('R3-E: a rejection after a partial digit token falls back to first-empty (no preferred digit)', async () => {
      adapterBridge.setLlmChatWithImage(async (_messages, _image, onToken) => {
        onToken('9');
        throw new Error('model failed after token');
      });
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      // `9` is out-of-range anyway, but on the error path the preferred index is null.
      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
      expectNoUncaught(consoleError);
    });

    it('R3-E: an llm-error line delivered as a token with no digit falls back to first-empty', async () => {
      adapterBridge.setLlmChatWithImage(async (_messages, _image, onToken, onDone) => {
        onToken('llm-error: engine stopped');
        onDone();
      });
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });

    it('R3-E: an llm-error line containing a digit still resolves a legal O', async () => {
      adapterBridge.setLlmChatWithImage(async (_messages, _image, onToken, onDone) => {
        onToken('llm-error: code 5 failed');
        onDone();
      });
      const { container } = renderGame();

      await playTurn(container, 0);

      // First digit is 5 and cell 5 is empty -> legal preferred cell.
      expectOnlyLegalMark(container, 0, 5);
      expect(statusText(container)).toBe('Your turn (X)');
    });

    it('R3-E: onDone with an empty accumulated response falls back to first-empty', async () => {
      adapterBridge.setLlmChatWithImage(async (_messages, _image, _onToken, onDone) => {
        onDone();
      });
      const { container, onDoneStreaming } = renderGame();

      await playTurn(container, 0);

      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });
  });

  describe('AC4/R4 — terminal outcomes and Play again', () => {
    it('R4-A: player win shows You win! 🎉 and Play again, fires onOutcome once, and freezes the board', async () => {
      scriptDecisionQueue(['4', '8']);
      const { container, onOutcome, onStartStreaming } = renderGame();

      await playTurn(container, 0);
      await playTurn(container, 1);
      clickCell(container, 2);
      await flushMicrotasks();

      expect(statusText(container)).toBe('You win! 🎉');
      expect(playAgainButton(container)).not.toBeNull();
      expect(onOutcome).toHaveBeenCalledTimes(1);
      expect(onOutcome).toHaveBeenCalledWith('X');
      // The winning X started no companion turn.
      expect(onStartStreaming).toHaveBeenCalledTimes(2);

      // No further marks after a terminal outcome.
      const before = marks(container);
      clickCell(container, 3);
      await flushMicrotasks();
      expect(marks(container)).toEqual(before);
      expect(statusText(container)).toBe('You win! 🎉');
    });

    it('R4-B: companion win shows Companion wins! and Play again, with no extra O after the win', async () => {
      scriptDecisionQueue(['3', '4', '5']);
      const { container, onOutcome, onDoneStreaming } = renderGame();

      await playTurn(container, 0);
      await playTurn(container, 1);
      await playTurn(container, 8);

      expect(statusText(container)).toBe('Companion wins!');
      expect(playAgainButton(container)).not.toBeNull();
      expect(onOutcome).toHaveBeenCalledTimes(1);
      expect(onOutcome).toHaveBeenCalledWith('O');
      expect(onDoneStreaming).toHaveBeenCalledTimes(3);
      const b = marks(container);
      expect(b.filter((m) => m === 'X')).toHaveLength(3);
      expect(b.filter((m) => m === 'O')).toHaveLength(3);

      clickCell(container, 2);
      await flushMicrotasks();
      expect(marks(container)).toEqual(b);
      expect(statusText(container)).toBe('Companion wins!');
    });

    it('R4-C: draw shows the shipped apostrophe copy and Play again', async () => {
      scriptDecisionQueue(['4', '2', '3', '7']);
      const { container, onOutcome, onDoneStreaming } = renderGame();

      await playTurn(container, 0);
      await playTurn(container, 8);
      await playTurn(container, 6);
      await playTurn(container, 5);
      clickCell(container, 1);
      await flushMicrotasks();

      expect(statusText(container)).toBe("It's a draw!");
      expect(playAgainButton(container)).not.toBeNull();
      expect(onOutcome).toHaveBeenCalledTimes(1);
      expect(onOutcome).toHaveBeenCalledWith('draw');
      expect(onDoneStreaming).toHaveBeenCalledTimes(4);
      expect(marks(container).every((m) => m === 'X' || m === 'O')).toBe(true);
    });

    it('R4-D: Play again clears the board to Your turn (X), removes Play again and starts a fresh game', async () => {
      scriptDecisionQueue(['4', '8']);
      const { container, onOutcome, onStartStreaming, onDoneStreaming } = renderGame();

      await playTurn(container, 0);
      await playTurn(container, 1);
      clickCell(container, 2);
      await flushMicrotasks();
      expect(statusText(container)).toBe('You win! 🎉');

      const playAgain = playAgainButton(container);
      expect(playAgain).not.toBeNull();
      act(() => {
        fireEvent.click(playAgain as HTMLButtonElement);
      });

      expect(marks(container)).toEqual(['', '', '', '', '', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(playAgainButton(container)).toBeNull();
      expect(onOutcome).toHaveBeenCalledTimes(1);

      // New game accepts X and triggers a companion O on a fresh empty cell.
      scriptDecision('6');
      await playTurn(container, 0);
      expectOnlyLegalMark(container, 0, 6);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onStartStreaming).toHaveBeenCalledTimes(3);
      expect(onDoneStreaming).toHaveBeenCalledTimes(3);
    });
  });

  describe('AC5/R5 — repeated games, rapid clicks and stale decisions', () => {
    it('R5-A: three consecutive games through Play again never double-mark or wedge', async () => {
      scriptDecisionQueue([
        // game 1 — player win (X 0,1,2; O 4,8)
        '4',
        '8',
        // game 2 — occupied attempt then companion win (X 0,2,6; O 1,4,7)
        '0',
        '4',
        '7',
        // game 3 — draw (X 0,8,6,5,1; O 4,2,3,7)
        '4',
        '2',
        '3',
        '7',
      ]);
      const { container, onOutcome } = renderGame();

      // Game 1
      await playTurn(container, 0);
      await playTurn(container, 1);
      clickCell(container, 2);
      await flushMicrotasks();
      expect(statusText(container)).toBe('You win! 🎉');
      expect(marks(container).filter((m) => m === 'X')).toHaveLength(3);
      expect(marks(container).filter((m) => m === 'O')).toHaveLength(2);

      // Game 2 (first decision names occupied cell 0 -> legal fallback at 1)
      act(() => {
        fireEvent.click(playAgainButton(container) as HTMLButtonElement);
      });
      expect(marks(container)).toEqual(['', '', '', '', '', '', '', '', '']);
      await playTurn(container, 0);
      expect(marks(container)[1]).toBe('O');
      await playTurn(container, 2);
      await playTurn(container, 6);
      expect(statusText(container)).toBe('Companion wins!');
      expect(marks(container)).toEqual(['X', 'O', 'X', '', 'O', '', 'X', 'O', '']);

      // Game 3 (draw)
      act(() => {
        fireEvent.click(playAgainButton(container) as HTMLButtonElement);
      });
      expect(marks(container)).toEqual(['', '', '', '', '', '', '', '', '']);
      await playTurn(container, 0);
      await playTurn(container, 8);
      await playTurn(container, 6);
      await playTurn(container, 5);
      clickCell(container, 1);
      await flushMicrotasks();
      expect(statusText(container)).toBe("It's a draw!");
      expect(marks(container).every((m) => m === 'X' || m === 'O')).toBe(true);

      // onOutcome fires once per game and re-arms across resets.
      expect(onOutcome.mock.calls.map((c) => c[0])).toEqual(['X', 'O', 'draw']);
    });

    it('R5-B: rapid consecutive clicks place exactly one X and start one companion turn', async () => {
      scriptDecision('4');
      const { container, onStartStreaming, onDoneStreaming } = renderGame();

      // Two different cells clicked in the same turn (synchronous, same batch).
      act(() => {
        fireEvent.click(cells(container)[0]);
        fireEvent.click(cells(container)[1]);
      });
      expect(marks(container)).toEqual(['X', '', '', '', '', '', '', '', '']);
      expect(statusText(container)).toBe('Companion is thinking…');
      expect(onStartStreaming).toHaveBeenCalledTimes(1);

      await advanceDelay(200);
      expect(marks(container)).toEqual(['X', '', '', '', 'O', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onStartStreaming).toHaveBeenCalledTimes(1);
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
    });

    it('R5-B: a click inside the 200 ms pre-capture delay places no second X', async () => {
      scriptDecision('4');
      const { container, onStartStreaming } = renderGame();

      clickCell(container, 0);
      // Still inside the 200 ms delay: board disabled + live hook rejects a non-X turn.
      clickCell(container, 5);
      expect(marks(container)).toEqual(['X', '', '', '', '', '', '', '', '']);
      expect(onStartStreaming).toHaveBeenCalledTimes(1);

      await advanceDelay(200);
      expect(marks(container)).toEqual(['X', '', '', '', 'O', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');
    });

    it('R5-C: unmount mid-turn cancels the turn once, and a late onDone mutates nothing', async () => {
      let releaseOnDone: (() => void) | null = null;
      adapterBridge.setLlmChatWithImage((_messages, _image, onToken, onDone) => {
        onToken('2');
        releaseOnDone = onDone;
        return new Promise<void>(() => {});
      });
      const { container, unmount, onStartStreaming, onDoneStreaming } = renderGame();

      clickCell(container, 0);
      await advanceDelay(200);
      expect(statusText(container)).toBe('Companion is thinking…');
      expect(onStartStreaming).toHaveBeenCalledTimes(1);

      act(() => {
        unmount();
      });
      // Cancel on unmount clears the active turn once (thinking + onDoneStreaming).
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);

      await act(async () => {
        releaseOnDone?.();
      });
      await flushMicrotasks();
      // The retired sequence ignores the late completion: no duplicate onDone.
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
      expectNoUncaught(consoleError);

      // A fresh game (new mount) is clean and interactive.
      scriptDecision('1');
      const fresh = renderGame();
      expect(marks(fresh.container)).toEqual(['', '', '', '', '', '', '', '', '']);
      expect(statusText(fresh.container)).toBe('Your turn (X)');
      await playTurn(fresh.container, 0);
      expectOnlyLegalMark(fresh.container, 0, 1);
    });

    it('R5-C: a late rejection after unmount is handled with no uncaught/unhandled error', async () => {
      let rejectLater: ((err: Error) => void) | null = null;
      adapterBridge.setLlmChatWithImage((_messages, _image, onToken, _onDone) => {
        onToken('4');
        return new Promise<void>((_resolve, reject) => {
          rejectLater = reject;
        });
      });
      const { container, unmount, onDoneStreaming } = renderGame();

      clickCell(container, 0);
      await advanceDelay(200);
      expect(statusText(container)).toBe('Companion is thinking…');

      act(() => {
        unmount();
      });
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);

      await act(async () => {
        rejectLater?.(new Error('late rejection'));
      });
      await flushMicrotasks();

      // The error was caught (logged) and did not become an unhandled rejection.
      expect(onDoneStreaming).toHaveBeenCalledTimes(1);
      expectNoUncaught(consoleError);
    });

    it('R5-C: a duplicate onDone and late promise rejection after Play again cannot mutate the fresh game', async () => {
      let call = 0;
      const decisions = ['3', '4', '5'];
      const late: Array<{ onDone: () => void; reject: (err: Error) => void }> = [];
      adapterBridge.setLlmChatWithImage((_messages, _image, onToken, onDone) => {
        const text = decisions[call++] ?? '';
        let rejectPromise: (err: Error) => void = () => {};
        const pending = new Promise<void>((_resolve, reject) => {
          rejectPromise = reject;
        });
        if (text) onToken(text);
        onDone();
        late.push({ onDone, reject: rejectPromise });
        return pending;
      });
      const { container, onStartStreaming, onDoneStreaming } = renderGame();

      await playTurn(container, 0); // X 0, O 3
      await playTurn(container, 1); // X 1, O 4
      await playTurn(container, 8); // X 8, O 5 -> O wins
      expect(statusText(container)).toBe('Companion wins!');
      expect(late).toHaveLength(3);

      act(() => {
        fireEvent.click(playAgainButton(container) as HTMLButtonElement);
      });
      expect(marks(container)).toEqual(['', '', '', '', '', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(playAgainButton(container)).toBeNull();

      // Late completions from the finished game: duplicate onDone + rejected promise.
      await act(async () => {
        for (const entry of late) {
          entry.onDone();
          entry.reject(new Error('late model failure'));
        }
      });
      await flushMicrotasks();

      // Fresh game untouched: no stale O, not disabled, no extra onDone.
      expect(marks(container)).toEqual(['', '', '', '', '', '', '', '', '']);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onDoneStreaming).toHaveBeenCalledTimes(3);
      expectNoUncaught(consoleError);

      // Fresh game still playable: an X starts its own companion turn with a legal O.
      scriptDecision('');
      await playTurn(container, 0);
      expectOnlyLegalMark(container, 0, 1);
      expect(statusText(container)).toBe('Your turn (X)');
      expect(onStartStreaming).toHaveBeenCalledTimes(4);
      expect(onDoneStreaming).toHaveBeenCalledTimes(4);
    });
  });
});
