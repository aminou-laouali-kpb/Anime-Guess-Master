import 'dart:convert';
import 'dart:io';

import 'package:animewho/application/game_controller.dart';
import 'package:animewho/application/monetization_controller.dart';
import 'package:animewho/data/monetization/ads_service.dart';
import 'package:animewho/data/storage/key_value_store.dart';
import 'package:animewho/domain/game/client_events.dart';
import 'package:animewho/domain/game/game_state.dart';
import 'package:animewho/domain/models/character.dart';
import 'package:animewho/domain/models/protocol_models.dart';
import 'package:animewho/domain/monetization/ad_policy.dart';
import 'package:animewho/l10n/trait_labels.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';
import 'server_wallet_test.dart' show FakeServer;

const _players = {
  'players': [
    {'id': 'me', 'name': 'Moi', 'lives': 3},
    {'id': 'opp', 'name': 'Rival', 'lives': 3},
  ],
};

Future<(TestHarness, ProviderContainer, FakeServer)> connected() async {
  final server = FakeServer();
  final h = TestHarness(stored: {StoreKeys.profileToken: 'P' * 32, StoreKeys.playerName: 'Moi'});
  h.accountApi = server.api(h.store);
  final c = h.container();
  addTearDown(c.dispose);
  c.read(gameControllerProvider.notifier).botRewardRetryDelay = Duration.zero;
  await c.read(monetizationControllerProvider.notifier).startup();
  h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
  return (h, c, server);
}

void startBotGame(TestHarness h, ProviderContainer c) {
  final game = c.read(gameControllerProvider.notifier);
  h.socket.open();
  game.playVsBot(BotLevel.easy);
  h.socket.receive('room_joined', {'code': 'R1', ..._players, 'characters': boardJson(), 'mode': 'bot'});
  h.socket.receive('game_start', {'currentTurnPlayerId': 'me', ..._players});
}

Future<void> settle() => Future<void>.delayed(const Duration(milliseconds: 20));

void main() {
  test('Éclats de fin de partie : ceux du serveur, puis doublés avec sa référence', () async {
    final (h, c, server) = await connected();
    startBotGame(h, c);
    h.socket.receive('game_over', {'winnerId': 'me', 'reason': 'correct_guess', 'opponentCharacterId': 'c2'});
    await settle();
    MonetizationState m() => c.read(monetizationControllerProvider);
    expect(m().lastGameReward, isNull, reason: 'rien tant que le serveur n’a pas crédité');
    expect(m().wallet.balance, 100);
    h.socket.receive('shards_earned', {'gameRef': 'g-1', 'amount': 5, 'shardsBalance': 105});
    expect(m().wallet.balance, 105);
    expect(m().lastGameReward?.amount, 5);

    server.pendingClaims = 0;
    expect(await c.read(monetizationControllerProvider.notifier).doubleLastGameReward(), 40);
    final offer = server.requests.lastWhere((r) => r.url.path == '/api/me/ad-offers');
    expect(jsonDecode(offer.body)['gameRef'], 'g-1');
    expect(m().lastGameReward?.doubled, isTrue);
  });

  test('Éclats reçus après avoir quitté l’écran de fin : seul le solde change', () async {
    final (h, c, _) = await connected();
    h.socket.receive('shards_earned', {'gameRef': 'g-1', 'amount': 5, 'shardsBalance': 105});
    expect(c.read(monetizationControllerProvider).wallet.balance, 105);
    expect(c.read(monetizationControllerProvider).lastGameReward, isNull);
  });

  test('égalité : ni défaite dans l’historique, ni défaite dans les statistiques', () async {
    final h = TestHarness();
    final c = h.container();
    addTearDown(c.dispose);
    c.read(gameControllerProvider);
    h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
    h.socket.receive('room_joined', {'code': 'R1', ..._players, 'characters': boardJson(), 'mode': 'quick'});
    h.socket.receive('game_start', {'currentTurnPlayerId': 'me', ..._players});
    h.socket.receive('last_chance', {'playerId': 'me'});
    expect(c.read(gameControllerProvider).canAsk, isFalse);
    expect(c.read(gameControllerProvider).canAct, isTrue);
    h.socket.receive('game_over', {'winnerId': null, 'reason': 'draw', 'opponentCharacterId': 'c2'});
    await settle();
    final s = c.read(gameControllerProvider);
    expect(s.phase, GamePhase.ended);
    expect((s.isDraw, s.isWinner), (true, false));
    final m = c.read(monetizationControllerProvider);
    expect(m.history.consecutiveLosses, 0);
    expect(m.lastGameReward?.amount, 20);
  });

  test('coffre du serveur : ouvert une fois, puis coffre bonus', () async {
    final (_, c, server) = await connected();
    final m = c.read(monetizationControllerProvider.notifier);
    expect((m.canClaimDailyChest, m.canClaimBonusChest), (true, false));
    expect(await m.claimDailyChest(), (reward: 30, streakDay: 3));
    expect(c.read(monetizationControllerProvider).wallet.balance, 130);
    expect((m.canClaimDailyChest, m.canClaimBonusChest), (false, true));
    expect(await m.claimDailyChest(), isNull);
    server.pendingClaims = 0;
    expect(await m.openBonusChest(), 40);
    expect(m.canClaimBonusChest, isFalse);
  });

  test('indice : chronos arrêtés pendant la vidéo, réessai tant que « pending », cartes écartées', () async {
    final (h, c, _) = await connected();
    startBotGame(h, c);
    expect(h.socket.sentOf<PlayVsBot>().single.payload['extraLife'], isTrue);
    final ctrl = c.read(gameControllerProvider.notifier);
    ctrl.syncEliminations(['c1']);
    expect(ctrl.canUseBotHint, isTrue);
    h.socket.sent.clear();
    final result = ctrl.watchForBotReward(BotRewardKind.hint);
    await settle();
    expect(h.ads.rewardedShown, [AdPlacement.rwBotHint]);
    expect(h.socket.sent.map((e) => e.name), ['bot_ad_pause', 'bot_ad_resume', 'use_bot_hint']);
    h.socket.receive('bot_reward', {'kind': 'hint', 'status': 'pending'});
    await settle();
    expect(h.socket.sentOf<UseBotReward>().map((e) => e.nonce), ['n1', 'n1']);
    h.socket.receive('bot_reward', {'kind': 'hint', 'status': 'granted', 'eliminatedIds': ['c3', 'c4', 'c5']});
    expect(await result, BotRewardResult.granted);
    expect(c.read(gameControllerProvider).myEliminatedIds, ['c1', 'c3', 'c4', 'c5']);
    expect(ctrl.canUseBotHint, isFalse, reason: 'un indice par partie');
  });

  test('vie supplémentaire : la partie reprend ; vidéo fermée trop tôt : rien n’est demandé', () async {
    final (h, c, _) = await connected();
    startBotGame(h, c);
    final ctrl = c.read(gameControllerProvider.notifier);
    h.socket.receive('wrong_guess', {'guesserId': 'me', 'guessedCharacterId': 'c4', 'lives': 0, 'currentTurnPlayerId': 'me'});
    h.socket.receive('extra_life_offer', {'seconds': 90});
    expect(c.read(gameControllerProvider).canAct, isFalse);
    h.ads.rewardedOutcome = RewardedOutcome.dismissed;
    expect(await ctrl.watchForBotReward(BotRewardKind.extraLife), BotRewardResult.noVideo);
    expect(h.socket.sentOf<UseBotReward>(), isEmpty);
    expect(h.socket.sentOf<BotAdResume>(), hasLength(1), reason: 'chronos relancés malgré tout');
    h.ads.rewardedOutcome = RewardedOutcome.earned;
    final result = ctrl.watchForBotReward(BotRewardKind.extraLife);
    await settle();
    h.socket.receive('bot_reward', {'kind': 'extra_life', 'status': 'granted', 'lives': 1});
    expect(await result, BotRewardResult.granted);
    final s = c.read(gameControllerProvider);
    expect((s.extraLifePending, s.me!.lives, s.canAct), (false, 1, true));
  });

  test('sans serveur : ni indice ni vie supplémentaire', () {
    final h = TestHarness(stored: {StoreKeys.playerName: 'Moi'});
    final c = h.container();
    addTearDown(c.dispose);
    startBotGame(h, c);
    expect(c.read(gameControllerProvider.notifier).canUseBotHint, isFalse);
    expect(h.socket.sentOf<PlayVsBot>().single.payload.containsKey('extraLife'), isFalse);
  });

  test('chaque trait du casting original a un libellé français', () {
    final cast = parseCharacters(
        jsonDecode(File('../artifacts/api-server/src/data/originals.json').readAsStringSync()));
    expect(cast.length, greaterThanOrEqualTo(24));
    for (final a in VerifiableAttribute.values.where((a) => a != VerifiableAttribute.universe)) {
      for (final v in cast.map((ch) => ch.trait(a)).toSet()) {
        expect(TraitLabels.fr.tables[a], contains(v), reason: '${a.wire} = $v');
      }
    }
  });
}
