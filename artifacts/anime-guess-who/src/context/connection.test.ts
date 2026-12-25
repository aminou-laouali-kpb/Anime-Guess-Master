import { describe, expect, it } from 'vitest';
import type { Character } from '@workspace/api-client-react';
import type { PlayerState } from '../lib/socket';
import { gameReducer, initialGameState, type GameAction, type GameState } from './gameReducer';

const ME = 'me';
const OPP = 'opp';
const players: PlayerState[] = [
  { id: ME, name: 'Moi', lives: 3 },
  { id: OPP, name: 'Rival', lives: 3 },
];
const characters = ['a', 'b', 'c'].map((id) => ({ id, name: `Perso ${id}` }) as Character);
const run = (actions: GameAction[], from: GameState = initialGameState) => actions.reduce(gameReducer, from);

const selecting = run([
  { type: 'connected' },
  { type: 'session', playerId: ME },
  { type: 'room_joined', code: 'ABC123', mode: 'quick', players, characters },
]);
const playing = run(
  [
    { type: 'select_character', characterId: 'a' },
    { type: 'game_start', currentTurnPlayerId: ME, players },
  ],
  selecting,
);
const over = (extra: Partial<Extract<GameAction, { type: 'game_over' }>> = {}): GameAction => ({
  type: 'game_over',
  winnerId: ME,
  opponentCharacterId: 'b',
  reason: 'correct_guess',
  ...extra,
});

describe('the opponent leaves', () => {
  it('cancels the game before it starts, with or without the new field', () => {
    for (const cancelled of [true, undefined]) {
      expect(gameReducer(selecting, { type: 'opponent_left', cancelled })).toMatchObject({
        phase: 'ended',
        gameOverReason: 'cancelled',
        winnerId: null,
      });
    }
  });

  it('is my win during the game, and shows their character', () => {
    const s = gameReducer(playing, { type: 'opponent_left', cancelled: false, opponentCharacterId: 'b' });
    expect(s).toMatchObject({
      gameOverReason: 'opponent_left',
      winnerId: ME,
      revealedOpponentCharacterId: 'b',
      opponentLeft: true,
    });
  });

  it('keeps the result, the character and the name after a finished game', () => {
    const s = run([over(), { type: 'opponent_left', cancelled: false, opponentCharacterId: null }], playing);
    expect(s).toMatchObject({
      gameOverReason: 'correct_guess',
      revealedOpponentCharacterId: 'b',
      opponentName: 'Rival',
      opponentLeft: true,
    });
  });
});

describe('the end of the log', () => {
  it('adds the entry that ended the game', () => {
    const finalEntry = { type: 'guess', guesserId: ME, guessedCharacterId: 'b', correct: true } as const;
    const s = gameReducer(playing, over({ finalEntry, logId: 'x' }));
    expect(s.gameLog).toEqual([{ ...finalEntry, id: 'x' }]);
    expect(gameReducer(playing, over()).gameLog).toEqual([]); // older server
  });

  it('adds the right guess that gave a last chance, whoever made it', () => {
    const mine = run(
      [{ type: 'make_guess', characterId: 'b' }, { type: 'last_chance', playerId: OPP, logId: 'x' }],
      playing,
    );
    expect(mine.gameLog).toEqual([{ id: 'x', type: 'guess', guesserId: ME, guessedCharacterId: 'b', correct: true }]);
    const theirs = gameReducer(playing, { type: 'last_chance', playerId: ME, logId: 'x' });
    expect(theirs.gameLog).toEqual([{ id: 'x', type: 'guess', guesserId: OPP, guessedCharacterId: 'a', correct: true }]);
  });
});

describe('the server no longer knows my game', () => {
  const gone: GameAction = { type: 'state_sync', room: null, now: 0 };

  it('keeps a result on screen, without a rematch', () => {
    const s = gameReducer(gameReducer(playing, over()), gone);
    expect(s).toMatchObject({ phase: 'ended', winnerId: ME, opponentLeft: true, opponentName: 'Rival' });
  });

  it('goes home from a running game, and stays in the queue', () => {
    expect(gameReducer(playing, gone).phase).toBe('home');
    expect(gameReducer({ ...initialGameState, phase: 'queue' }, gone).phase).toBe('queue');
  });
});

describe('connection messages', () => {
  it('are all cleared by a working connection', () => {
    const s = run(
      [
        { type: 'disconnected', replaced: true, message: 'Ailleurs' },
        { type: 'idle_disconnected' },
        { type: 'connection_refused', message: 'Complet' },
      ],
      playing,
    );
    expect(s).toMatchObject({
      isConnected: false,
      connectionReplaced: true,
      closedMessage: 'Ailleurs',
      pausedForIdle: true,
      connectionNotice: 'Complet',
    });
    expect(gameReducer(s, { type: 'connected' })).toMatchObject({
      isConnected: true,
      connectionReplaced: false,
      closedMessage: null,
      pausedForIdle: false,
      connectionNotice: null,
    });
  });
});
