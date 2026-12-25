import 'package:animewho/application/game_controller.dart';
import 'package:animewho/application/monetization_controller.dart';
import 'package:animewho/data/storage/key_value_store.dart';
import 'package:animewho/domain/game/client_events.dart';
import 'package:animewho/domain/game/game_reducer.dart';
import 'package:animewho/domain/game/game_state.dart';
import 'package:animewho/domain/game/server_events.dart';
import 'package:animewho/domain/models/protocol_models.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';

const _twoPlayers = {
  'players': [
    {'id': 'me', 'name': 'Moi', 'lives': 3},
    {'id': 'opp', 'name': 'Rival', 'lives': 3},
  ],
};

Map<String, dynamic> room(String phase, {Map<String, dynamic> extra = const {}}) => {
      'code': 'OLD123', 'phase': phase, ..._twoPlayers, 'characters': boardJson(), 'myCharacterId': 'c1',
      'myEliminatedIds': <String>[], 'opponentReady': true, 'opponentConnected': true, 'mode': 'quick',
      'currentTurnPlayerId': 'me', 'log': <Object>[], 'timer': {'actingPlayerId': null, 'msLeft': null}, ...extra,
    };

Map<String, dynamic> joined([String code = 'NEW456']) =>
    {'code': code, 'phase': 'selection', ..._twoPlayers, 'characters': boardJson(), 'mode': 'quick'};

(TestHarness, ProviderContainer, GameController) start() {
  final h = TestHarness(stored: {StoreKeys.playerName: 'Moi'});
  final c = h.container();
  addTearDown(c.dispose);
  final ctrl = c.read(gameControllerProvider.notifier);
  h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
  return (h, c, ctrl);
}

void main() {
  group('entrer dans une partie', () {
    test('avant la connexion : une seule demande, après state_sync', () {
      final (h, c, ctrl) = start();
      ctrl.joinQueue();
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
      expect(h.socket.sentOf<JoinLobby>(), isEmpty, reason: 'mise en tampon, elle partirait deux fois');
      h.socket.push(const ConnectedEvent());
      expect(h.socket.sentOf<JoinLobby>(), isEmpty);
      h.socket.receive('state_sync', {'room': null});
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
      // Coupure en file : le serveur nous en a retirés, on s'y remet une fois.
      h.socket.drop();
      h.socket.open();
      expect(h.socket.sentOf<JoinLobby>(), hasLength(2));
    });

    test('salle privée : le code perdu dans une coupure est redemandé', () {
      final (h, c, ctrl) = start();
      h.socket.open();
      ctrl.createPrivateRoom();
      h.socket.drop();
      h.socket.open();
      expect(h.socket.sentOf<CreateRoom>(), hasLength(2));
      expect(c.read(gameControllerProvider).phase, GamePhase.lobby);
    });

    test('une partie en cours rendue par le serveur passe avant la demande', () {
      final (h, c, ctrl) = start();
      ctrl.joinQueue();
      h.socket.open(room: room('playing'));
      expect(c.read(gameControllerProvider).phase, GamePhase.playing);
      expect(h.socket.sentOf<JoinLobby>(), isEmpty);
    });

    test('un vieil écran de fin ne passe pas avant la demande', () {
      final (h, c, ctrl) = start();
      ctrl.joinQueue();
      h.socket.open(room: room('ended'));
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
    });
  });

  group('quitter', () {
    test('un room_joined parti avant l’accusé ne ramène pas dans une partie fantôme', () {
      final (h, c, ctrl) = start();
      h.socket.open();
      h.socket.ackLeaves = false;
      ctrl.joinQueue();
      ctrl.leaveGame();
      h.socket.receive('room_joined', joined());
      h.socket.receive('timer', {'actingPlayerId': null, 'msLeft': 90000});
      expect(c.read(gameControllerProvider).phase, GamePhase.home);
      // Même si on est déjà revenu dans la file.
      ctrl.joinQueue();
      h.socket.receive('opponent_left', {'cancelled': true, 'opponentCharacterId': null});
      h.socket.receive('room_joined', joined());
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
      h.socket.push(const LeaveAcknowledgedEvent());
      expect(h.socket.sentOf<JoinLobby>(), hasLength(2));
      h.socket.receive('room_joined', joined());
      expect(c.read(gameControllerProvider).phase, GamePhase.selection);
    });

    testWidgets('accusé perdu (anti-flood) : renvoyé, la nouvelle demande attend', (tester) async {
      final (h, c, ctrl) = start();
      h.socket.open(room: room('playing'));
      h.socket.ackLeaves = false;
      ctrl.leaveGame();
      ctrl.joinQueue();
      expect(h.socket.sentOf<JoinLobby>(), isEmpty);
      h.socket.ackLeaves = true;
      await tester.pump(kLeaveRetryDelay);
      await tester.pump();
      expect(h.socket.sentOf<LeaveRoom>(), hasLength(2));
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
      h.socket.receive('room_joined', joined());
      expect(c.read(gameControllerProvider).phase, GamePhase.selection);
      await tester.pump(kLeaveRetryDelay);
      expect(h.socket.sentOf<LeaveRoom>(), hasLength(2));
    });

    testWidgets('connexion morte sans qu’on le sache : quittée au retour', (tester) async {
      final (h, c, ctrl) = start();
      h.socket.open(room: room('playing'));
      h.socket.ackLeaves = false; // rien n'arrive au serveur
      ctrl.leaveGame();
      await tester.pump(const Duration(seconds: 12));
      ctrl.joinQueue();
      h.socket.drop('ping timeout');
      h.socket.ackLeaves = true;
      final before = h.socket.sentOf<LeaveRoom>().length;
      h.socket.open(room: room('playing'));
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
      expect(h.socket.sentOf<LeaveRoom>(), hasLength(before + 1));
      await tester.pump();
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
    });

    test('hors ligne : quittée aussi côté serveur au retour, sans y revenir', () async {
      final (h, c, ctrl) = start();
      h.socket.open(room: room('playing'));
      h.socket.drop();
      ctrl.leaveGame();
      expect(h.socket.sentOf<LeaveRoom>(), isEmpty);
      final notices = <GameNotice>[];
      ctrl.notices.listen(notices.add);
      h.socket.open(room: room('playing'));
      expect(c.read(gameControllerProvider).phase, GamePhase.home);
      expect(h.socket.sentOf<LeaveRoom>(), hasLength(1));
      expect(notices, isEmpty);
      await Future<void>.delayed(Duration.zero); // accusé reçu
      // La fois suivante, tout est oublié : une vraie partie est rendue.
      h.socket.drop();
      h.socket.open(room: room('playing'));
      expect(c.read(gameControllerProvider).phase, GamePhase.playing);
    });

    test('hors ligne puis nouvelle partie : la demande remplace l’ancienne partie', () async {
      final (h, c, ctrl) = start();
      h.socket.open(room: room('playing'));
      h.socket.drop();
      ctrl.leaveGame();
      ctrl.joinQueue();
      h.socket.open(room: room('playing'));
      expect(h.socket.sentOf<LeaveRoom>(), hasLength(1), reason: 'le serveur ignore join_lobby pendant une partie');
      await Future<void>.delayed(Duration.zero);
      expect(c.read(gameControllerProvider).phase, GamePhase.queue);
      expect(h.socket.sentOf<JoinLobby>(), hasLength(1));
    });

    test('annuler une demande jamais envoyée ne quitte pas la partie rendue ensuite', () {
      final (h, c, ctrl) = start();
      ctrl.joinQueue();
      ctrl.leaveGame();
      h.socket.open(room: room('playing'));
      expect(c.read(gameControllerProvider).phase, GamePhase.playing);
      expect(h.socket.sentOf<LeaveRoom>(), isEmpty);
    });
  });

  group('fins de partie', () {
    test('annulée : ni gagnant, ni gain, ni partie comptée', () async {
      final (h, c, _) = start();
      h.socket.open();
      c.read(monetizationControllerProvider);
      h.socket.receive('room_joined', joined());
      h.socket.receive('opponent_left', {'cancelled': true, 'opponentCharacterId': null});
      await Future<void>.delayed(Duration.zero);
      final s = c.read(gameControllerProvider);
      expect(s.phase, GamePhase.ended);
      expect(s.isCancelled, isTrue);
      expect(s.isWinner, isFalse);
      expect(s.isDraw, isFalse);
      expect(s.opponentDisplayName, 'Rival');
      final m = c.read(monetizationControllerProvider);
      expect(m.history.gamesCompleted, 0);
      expect(m.wallet.balance, 0);
      expect(h.analytics.names, isNot(contains('game_end')));
    });

    test('abandon en pleine partie : victoire, personnage révélé', () {
      final (h, c, _) = start();
      h.socket.open(room: room('playing'));
      h.socket.receive('opponent_left', {'cancelled': false, 'opponentCharacterId': 'c9'});
      final s = c.read(gameControllerProvider);
      expect(s.isWinner, isTrue);
      expect(s.revealedOpponentCharacter?.id, 'c9');
      expect(h.analytics.names, contains('game_end'));
    });

    test('le coup décisif est ajouté au récapitulatif, une seule fois', () {
      final (h, c, _) = start();
      h.socket.open(room: room('playing'));
      final over = {
        'winnerId': 'me', 'reason': 'correct_guess', 'opponentCharacterId': 'c9',
        'finalEntry': {'type': 'guess', 'guesserId': 'me', 'guessedCharacterId': 'c9', 'correct': true},
      };
      h.socket.receive('game_over', over);
      h.socket.receive('game_over', over);
      final entry = c.read(gameControllerProvider).gameLog.single as GuessEntry;
      expect(entry.correct, isTrue);
      expect(entry.id, isNotEmpty);
    });

    test('rechargée : temps, score et nom de l’adversaire parti', () {
      final (h, c, _) = start();
      h.socket.open(room: room('ended', extra: {
        'players': [_twoPlayers['players']!.first],
        'gameOverReason': 'draw',
        'turnMs': {'me': 1000, 'opp': 2000},
        'ratingUpdate': {'ranked': true, 'rating': 1016, 'delta': 16},
        'opponentName': 'Rival',
      }));
      final s = c.read(gameControllerProvider);
      expect(s.turnMs, {'me': 1000, 'opp': 2000});
      expect(s.ratingUpdate?.delta, 16);
      expect(s.opponentLeft, isTrue);
      expect(s.opponentDisplayName, 'Rival');
    });

    test('salle expirée pendant une coupure : le résultat reste, sans revanche', () {
      final (h, c, ctrl) = start();
      h.socket.open(room: room('playing'));
      h.socket.receive('game_over', {'winnerId': 'me', 'reason': 'correct_guess', 'opponentCharacterId': 'c9'});
      final notices = <GameNotice>[];
      ctrl.notices.listen(notices.add);
      h.socket.drop();
      h.socket.open();
      final s = c.read(gameControllerProvider);
      expect(s.phase, GamePhase.ended);
      expect(s.isWinner, isTrue);
      expect(s.opponentLeft, isTrue);
      expect(notices, isEmpty);
    });
  });

  test('mon mauvais pronostic est écarté et synchronisé, pas celui de l’adversaire', () {
    final (h, c, _) = start();
    h.socket.open(room: room('playing', extra: {'myEliminatedIds': ['c2']}));
    h.socket.receive('wrong_guess', {'guesserId': 'opp', 'guessedCharacterId': 'c3', 'lives': 2, 'currentTurnPlayerId': 'me'});
    h.socket.receive('wrong_guess', {'guesserId': 'me', 'guessedCharacterId': 'c4', 'lives': 2, 'currentTurnPlayerId': 'opp'});
    expect(c.read(gameControllerProvider).myEliminatedIds, ['c2', 'c4']);
    expect(h.socket.sentOf<SyncEliminations>().single.eliminatedIds, ['c2', 'c4']);
  });

  group('connexion fermée par le serveur', () {
    test('inactif : reprise automatique au retour dans l’app', () {
      final (h, c, ctrl) = start();
      h.socket.open();
      h.socket.receive('session_closed', {'reason': 'idle', 'message': 'Inactif.'});
      h.socket.drop('io server disconnect');
      expect(c.read(gameControllerProvider).closedReason, SessionCloseReason.idle);
      expect(c.read(gameControllerProvider).connectionReplaced, isFalse);
      final calls = h.socket.connectCalls;
      ctrl.onAppResumed(away: const Duration(minutes: 12));
      expect(h.socket.connectCalls, calls + 1);
      h.socket.open();
      expect(c.read(gameControllerProvider).closedReason, isNull);
    });

    for (final reason in ['replaced', 'flood']) {
      test('$reason : jamais de reprise sans le joueur', () {
        final (h, _, ctrl) = start();
        h.socket.open();
        h.socket.receive('session_closed', {'reason': reason, 'message': 'x'});
        h.socket.drop('io server disconnect');
        final calls = h.socket.connectCalls;
        ctrl.onAppResumed(away: const Duration(minutes: 12));
        expect(h.socket.connectCalls, calls);
        ctrl.resumeHere();
        expect(h.socket.reconnectCalls, 1);
      });
    }

    testWidgets('serveur plein : nouvel essai tout seul, message une seule fois', (tester) async {
      final (h, _, ctrl) = start();
      final notices = <GameNotice>[];
      ctrl.notices.listen(notices.add);
      final calls = h.socket.connectCalls;
      h.socket.push(const ConnectErrorEvent('server_full', refused: true));
      await tester.pump(const Duration(seconds: 7));
      expect(h.socket.connectCalls, calls + 1);
      h.socket.push(const ConnectErrorEvent('server_full', refused: true));
      await tester.pump(const Duration(seconds: 7));
      expect(h.socket.connectCalls, calls + 1, reason: 'l’attente s’allonge');
      await tester.pump(const Duration(seconds: 6));
      expect(h.socket.connectCalls, calls + 2);
      expect(notices.map((n) => n.kind), [NoticeKind.serverFull]);
    });

    testWidgets('version refusée : aucun nouvel essai', (tester) async {
      final (h, _, _) = start();
      final calls = h.socket.connectCalls;
      h.socket.push(const ConnectErrorEvent('app_outdated', refused: true));
      await tester.pump(const Duration(minutes: 5));
      expect(h.socket.connectCalls, calls);
    });
  });
}
