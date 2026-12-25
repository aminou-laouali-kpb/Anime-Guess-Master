import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Character } from '@workspace/api-client-react';
import { alertFor, type AlertMoment } from './alerts';
import { codeFromSearch, normalizeCode } from './invite';
import { ChunkLoadError, loadScreen, reloadOnce } from './lazy-screen';
import { logLine } from './log-text';
import { ruledOutBy } from './questions';
import type { GameLogEntry } from './socket';

describe('loading a screen', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('tries a second time', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValue('screen');
    const reload = vi.fn();
    const screen = loadScreen(load, reload);
    await vi.runAllTimersAsync();
    await expect(screen).resolves.toBe('screen');
    expect(reload).not.toHaveBeenCalled();
  });

  it('gives up only when a reload was already tried', async () => {
    const screen = loadScreen(() => Promise.reject(new Error('gone')), () => false);
    const failure = expect(screen).rejects.toBeInstanceOf(ChunkLoadError);
    await vi.runAllTimersAsync();
    await failure;
  });

  it('never reloads in a loop, nor when it cannot remember doing it', () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
    const reload = vi.fn();
    const now = 1_000_000_000;
    expect(reloadOnce(now, () => storage, reload)).toBe(true);
    expect(reloadOnce(now + 5_000, () => storage, reload)).toBe(false);
    expect(reloadOnce(now + 120_000, () => storage, reload)).toBe(true);
    const blocked = () => {
      throw new Error('SecurityError');
    };
    expect(reloadOnce(now, blocked, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(2);
  });
});

describe('invite links', () => {
  it('reads the code from a link, a pasted link or a typed code', () => {
    expect(codeFromSearch('?code=abc234')).toBe('ABC234');
    expect(codeFromSearch('?utm=x')).toBe('');
    expect(normalizeCode('https://exemple.fr/?code=abc234&x=1')).toBe('ABC234');
    expect(normalizeCode(' abc-234 ')).toBe('ABC234');
  });
});

describe('sound and vibration', () => {
  const moment = (extra: Partial<AlertMoment> = {}): AlertMoment => ({
    phase: 'playing',
    myTurn: false,
    pendingQuestion: null,
    ...extra,
  });

  it('marks a match, my turn and a question, once each', () => {
    expect(alertFor(moment({ phase: 'queue' }), moment({ phase: 'selection' }))).toBe('match');
    expect(alertFor(moment(), moment({ myTurn: true }))).toBe('turn');
    expect(alertFor(moment(), moment({ pendingQuestion: 'Blond ?' }))).toBe('question');
    expect(alertFor(moment({ myTurn: true }), moment({ myTurn: true }))).toBeNull();
  });

  it('stays quiet when I just answered, and at the end', () => {
    expect(alertFor(moment({ pendingQuestion: 'Blond ?' }), moment({ myTurn: true }))).toBeNull();
    expect(alertFor(moment(), moment({ phase: 'ended', myTurn: true }))).toBeNull();
  });
});

const board = [
  { id: 'a', name: 'Naruto', hairColor: 'blonde' },
  { id: 'b', name: 'Sasuke', hairColor: 'black' },
  { id: 'c', name: 'Itachi', hairColor: 'black' },
] as Character[];
const asked = (answer: 'yes' | 'no'): GameLogEntry => ({
  id: '1', type: 'qna', askerId: 'me', verified: true, attribute: 'hairColor', value: 'black', question: '', answer,
});

describe('a verified answer', () => {
  it('rules out the cards that contradict it, minus those already crossed out', () => {
    expect(ruledOutBy(asked('yes'), board, new Set())).toEqual(['a']);
    expect(ruledOutBy(asked('no'), board, new Set(['b']))).toEqual(['c']);
  });

  it('rules out nothing when it is only the word of the opponent', () => {
    const free: GameLogEntry = { id: '2', type: 'qna', askerId: 'me', question: 'Est-il blond ?', answer: 'yes' };
    expect(ruledOutBy(free, board, new Set())).toEqual([]);
  });
});

describe('the line under the turn banner', () => {
  it('says who did what', () => {
    expect(logLine(asked('no'), 'me', 'Rival', board)).toMatchObject({ who: 'Toi', outcome: 'NON', tone: 'bad' });
    expect(logLine(asked('yes'), 'other', 'Rival', board)).toMatchObject({ who: 'Rival', outcome: 'OUI' });
    const guess: GameLogEntry = { id: '3', type: 'guess', guesserId: 'opp', guessedCharacterId: 'b' };
    expect(logLine(guess, 'me', 'Rival', board)).toMatchObject({ who: 'Rival', what: 'Sasuke', tone: 'bad' });
    expect(logLine({ ...guess, correct: true }, 'me', 'Rival', board).tone).toBe('good');
  });

  it('does not add a second question mark', () => {
    const free: GameLogEntry = { id: '4', type: 'qna', askerId: 'me', question: 'Est-il blond ?', answer: 'yes' };
    expect(logLine(free, 'me', 'Rival', board).what).toBe('Est-il blond ?');
  });
});
