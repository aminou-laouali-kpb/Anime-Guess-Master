import 'package:animewho/app.dart';
import 'package:animewho/application/game_controller.dart';
import 'package:animewho/config/app_config.dart';
import 'package:animewho/data/api/account_api.dart';
import 'package:animewho/data/storage/key_value_store.dart';
import 'package:animewho/domain/game/client_events.dart';
import 'package:animewho/domain/game/game_state.dart';
import 'package:animewho/domain/game/server_events.dart';
import 'package:animewho/ui/widgets/character_card.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

import '../helpers/fakes.dart';

Map<String, dynamic> _players() => {
      'players': [
        {'id': 'me', 'name': 'Moi', 'lives': 3},
        {'id': 'opp', 'name': 'Rival', 'lives': 3},
      ],
    };

Future<TestHarness> pumpApp(
  WidgetTester tester, {
  Map<String, String>? stored,
  TestHarness? harness,
  bool online = true,
  List<Locale> locales = const [Locale('fr', 'FR')],
}) async {
  tester.view.physicalSize = const Size(1080, 2340);
  tester.view.devicePixelRatio = 2.75;
  addTearDown(tester.view.reset);
  tester.platformDispatcher.localesTestValue = locales;
  addTearDown(tester.platformDispatcher.clearLocalesTestValue);
  final h = harness ?? TestHarness(stored: stored);
  await tester.pumpWidget(ProviderScope(overrides: h.overrides, child: const AnimeWhoApp(startMonetization: false)));
  if (online) h.socket.open();
  await tester.pump();
  return h;
}

Future<void> startGame(WidgetTester tester, TestHarness h, {String mode = 'quick', String turn = 'me'}) async {
  h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
  h.socket.receive('room_joined', {'code': 'R1', 'phase': 'selection', ..._players(), 'characters': boardJson(), 'mode': mode});
  await tester.pump();
  h.socket.receive('character_assigned', {'characterId': 'c1'});
  h.socket.receive('game_start', {'currentTurnPlayerId': turn, ..._players()});
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 300));
  // Le toast « personnage choisi au hasard » couvrirait les boutons d'action.
  scaffoldMessengerKey.currentState?.removeCurrentSnackBar();
  await tester.pump();
}

void main() {
  testWidgets('accueil : pseudo demandé au premier lancement, puis partie rapide', (tester) async {
    final h = await pumpApp(tester);
    await tester.pump();
    expect(find.text('Choisis ton nom de combat'), findsOneWidget);
    await tester.enterText(find.byKey(const Key('name-field')), 'Kenji');
    await tester.pump();
    await tester.tap(find.byKey(const Key('name-submit')));
    await tester.pumpAndSettle();
    expect(h.store.getString(StoreKeys.playerName), 'Kenji');
    expect(find.text('Kenji'), findsOneWidget);
    expect(find.textContaining('Qui est-ce'), findsNothing);

    await tester.tap(find.text('Partie rapide'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(h.socket.sentOf<JoinLobby>().single.playerName, 'Kenji');
    expect(find.text('RECHERCHE D’UN ADVERSAIRE'), findsOneWidget);
    h.socket.receive('in_queue', {'position': 1});
    await tester.pump();
    expect(find.text('Position dans la file : 1'), findsOneWidget);
    // Bannière factice autorisée dans la file d'attente.
    expect(find.byKey(const ValueKey('fake-banner-ban_queue')), findsOneWidget);
  });

  testWidgets('égalité : titre, explication et temps de chacun', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    h.socket.receive('last_chance', {'playerId': 'me'});
    await tester.pump();
    expect(find.text('DERNIÈRE CHANCE : DEVINE !'), findsOneWidget);
    FilledButton button(String key) => tester.widget<FilledButton>(find.byKey(Key(key)));
    expect(button('ask-button').onPressed, isNull, reason: 'on ne peut plus que deviner');
    expect(button('guess-button').onPressed, isNotNull);
    h.socket.receive('game_over', {
      'winnerId': null, 'reason': 'draw', 'opponentCharacterId': 'c2', 'turnMs': {'me': 61200, 'opp': 61900},
    });
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('ÉGALITÉ !'), findsOneWidget);
    expect(find.text('Ton temps : 61 s · Adversaire : 62 s'), findsOneWidget);
  });

  testWidgets('dernière vie contre l’ordinateur : proposition, puis refus', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h, mode: 'bot');
    h.socket.receive('extra_life_offer', {'seconds': 90});
    await tester.pump();
    expect(find.byKey(const Key('extra-life')), findsOneWidget);
    await tester.tap(find.byKey(const Key('extra-life-decline')));
    expect(h.socket.sentOf<DeclineExtraLife>(), hasLength(1));
    h.socket.receive('bot_reward', {'kind': 'extra_life', 'status': 'granted', 'lives': 1});
    await tester.pump();
    expect(find.byKey(const Key('extra-life')), findsNothing);
  });

  testWidgets('partie privée : le code de la salle s’affiche', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await tester.tap(find.text('Créer une partie privée'));
    await tester.pump();
    h.socket.receive('room_created', {'code': 'K7P2QX'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('K7P2QX'), findsOneWidget);
    expect(h.socket.sentOf<CreateRoom>(), hasLength(1));
  });

  testWidgets('sélection : choisir puis valider envoie select_character', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
    h.socket.receive('room_joined', {'code': 'R1', 'phase': 'selection', ..._players(), 'characters': boardJson(), 'mode': 'quick'});
    h.socket.receive('timer', {'actingPlayerId': null, 'msLeft': 90000});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('CHOISIS TON PERSONNAGE SECRET'), findsOneWidget);
    expect(find.textContaining('SINON ON CHOISIT POUR TOI'), findsOneWidget);
    // Aucune pub sur l'écran de sélection.
    expect(find.byKey(const ValueKey('fake-banner-ban_home')), findsNothing);
    await tester.tap(find.text('Héros C'));
    await tester.pump();
    await tester.tap(find.byKey(const Key('confirm-character')));
    await tester.pump();
    expect(h.socket.sentOf<SelectCharacter>().single.characterId, 'c2');
    expect(find.text('EN ATTENTE DE L’ADVERSAIRE'), findsOneWidget);
  });

  testWidgets('partie : question vérifiée, élimination d’une carte', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    expect(find.byKey(const Key('turn-banner')), findsOneWidget);
    expect(find.text('À TOI DE JOUER'), findsOneWidget);

    // Écarter une carte : synchronisée avec le serveur.
    await tester.tap(find.text('Héros E'));
    await tester.pump();
    expect(h.socket.sentOf<SyncEliminations>().last.eliminatedIds, ['c4']);

    await tester.tap(find.byKey(const Key('ask-button')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ChoiceChip, 'Yeux'));
    await tester.pump();
    await tester.tap(find.widgetWithText(ChoiceChip, 'rouges'));
    await tester.pump();
    expect(find.text('« Ton personnage a-t-il les yeux rouges ? »'), findsOneWidget);
    await tester.tap(find.byKey(const Key('send-question')));
    await tester.pumpAndSettle();
    final sent = h.socket.sentOf<AskVerifiedQuestion>().single;
    expect(sent.payload, {'attribute': 'eyeColor', 'value': 'red'});

    // Réponse du serveur : proposition d'écarter les personnages exclus.
    h.socket.receive('question_answered', {
      'type': 'qna', 'question': null, 'verified': true, 'attribute': 'eyeColor', 'value': 'red',
      'answer': 'yes', 'askerId': 'me', 'currentTurnPlayerId': 'opp',
    });
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('Les écarter'), findsOneWidget);
    expect(find.text('TOUR DE L’ADVERSAIRE'), findsOneWidget);
  });

  testWidgets('partie : question libre reçue, réponse OUI', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h, turn: 'opp');
    h.socket.receive('question_asked', {'question': 'Porte-t-il un chapeau ?', 'askerId': 'opp'});
    await tester.pump();
    expect(find.byKey(const Key('incoming-question')), findsOneWidget);
    // Une touche dans la même demi-seconde visait la grille, pas « OUI ».
    await tester.tap(find.text('OUI'));
    expect(h.socket.sent.whereType<AnswerQuestion>(), isEmpty);
    await tester.pump(const Duration(milliseconds: 500));
    await tester.tap(find.text('OUI'));
    await tester.pump();
    expect(h.socket.sent.whereType<AnswerQuestion>().single.payload, {'answer': 'yes'});
  });

  testWidgets('fin : victoire, révélation, revanche et retour à l’accueil', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    h.socket.receive('game_over', {'winnerId': 'me', 'reason': 'correct_guess', 'opponentCharacterId': 'c7'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('VICTOIRE !'), findsOneWidget);
    expect(find.byKey(const Key('revealed-card')), findsOneWidget);
    expect(find.text('+20 Éclats gagnés'), findsOneWidget);

    await tester.ensureVisible(find.byKey(const Key('rematch')));
    await tester.pump();
    await tester.tap(find.byKey(const Key('rematch')));
    await tester.pump();
    expect(h.socket.sentOf<RequestRematch>(), hasLength(1));

    await tester.ensureVisible(find.byKey(const Key('back-home')));
    await tester.tap(find.byKey(const Key('back-home')));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(h.socket.sentOf<LeaveRoom>(), hasLength(1));
    final container = ProviderScope.containerOf(tester.element(find.byType(GameShell)));
    expect(container.read(gameControllerProvider).phase, GamePhase.home);
    // 1re partie : l'interstitiel est refusé par les règles de fréquence.
    expect(h.ads.interstitialsShown, isEmpty);
    expect(h.analytics.names, contains('ad_interstitial_skip'));
  });

  testWidgets('connexion perdue puis remplacée par un autre appareil', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    h.socket.push(const ConnectedEvent());
    await tester.pump();
    h.socket.push(const DisconnectedEvent('transport close'));
    await tester.pump();
    expect(find.text('Connexion perdue : reconnexion en cours…'), findsOneWidget);
    h.socket.push(const DisconnectedEvent('io server disconnect'));
    await tester.pump();
    expect(find.text('Reprendre ici'), findsOneWidget);
    await tester.tap(find.text('Reprendre ici'));
    await tester.pump();
    expect(h.socket.reconnectCalls, 1);
  });

  testWidgets('premier lancement : l’âge avant tout, sans rien présélectionner', (tester) async {
    final h = await pumpApp(tester,
        harness: TestHarness(age: null, clock: () => DateTime(2027, 6, 15), stored: {StoreKeys.playerName: 'Moi'}),
        online: false);
    expect(find.byKey(const Key('age-month')), findsOneWidget);
    expect(find.textContaining('13'), findsNothing, reason: 'l’écran ne dit pas quel âge il faut avoir');
    FilledButton button() => tester.widget<FilledButton>(find.byKey(const Key('age-continue')));
    expect(button().onPressed, isNull);
    expect(h.socket.connectCalls, 0);

    await tester.tap(find.byKey(const Key('age-month')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('juillet').last);
    await tester.pumpAndSettle();
    expect(button().onPressed, isNull);
    await tester.tap(find.byKey(const Key('age-year')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('2027').last);
    await tester.pumpAndSettle();
    expect(button().onPressed, isNull, reason: 'date à venir');
    await tester.tap(find.byKey(const Key('age-year')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('2021').last);
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('age-continue')));
    await tester.pump();
    expect(find.byKey(const Key('age-refused')), findsOneWidget);
    expect(h.socket.connectCalls, 0);
    expect(h.socket.sent, isEmpty);
    expect(h.ads.consentUnderAge, isNull);

    // Lancement suivant : toujours refusé, toujours rien d'envoyé.
    final again = TestHarness(age: h.store.getString(StoreKeys.age), clock: () => DateTime(2027, 9));
    var apiCalls = 0;
    again.accountApi = AccountApi(
      baseUrl: 'http://test.local',
      profileToken: () => null,
      client: MockClient((_) async {
        apiCalls++;
        return http.Response('{}', 200);
      }),
    );
    await tester.pumpWidget(const SizedBox());
    await tester.pumpWidget(ProviderScope(overrides: again.overrides, child: const AnimeWhoApp()));
    await tester.pump(const Duration(seconds: 10));
    expect(find.byKey(const Key('age-refused')), findsOneWidget);
    expect(again.socket.connectCalls, 0);
    expect(apiCalls, 0);
    expect(again.ads.initialized, isFalse);
  });

  testWidgets('anglais selon le téléphone, français pour les autres langues', (tester) async {
    await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'}, locales: const [Locale('en', 'US')]);
    expect(find.text('Quick match'), findsOneWidget);
    tester.platformDispatcher.localesTestValue = const [Locale('de')];
    await tester.pump();
    await tester.pump();
    expect(find.text('Partie rapide'), findsOneWidget);
  });

  testWidgets('invitation : partage du code et du lien', (tester) async {
    final harness = TestHarness(stored: {StoreKeys.playerName: 'Moi'})
      ..config = const AppConfig(
        apiBaseUrl: 'http://test.local', enableAdMob: false, revenueCatAppleKey: '', revenueCatGoogleKey: '',
        verboseAnalytics: false, webUrl: 'https://exemple.fr',
      );
    final h = await pumpApp(tester, harness: harness);
    await tester.tap(find.text('Créer une partie privée'));
    h.socket.receive('room_created', {'code': 'K7P2QX'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.byKey(const Key('share-invite')));
    await tester.pump();
    expect(h.shared.single, contains('K7P2QX\nhttps://exemple.fr/?code=K7P2QX'));
    expect(h.analytics.names, contains('invite_share'));
  });

  testWidgets('invitation : lien ouvert avant le pseudo et la connexion, puis rejoint', (tester) async {
    final h = await pumpApp(tester, online: false);
    h.links.add(Uri.parse('animewho://p/k7p2qx'));
    await tester.pump();
    await tester.enterText(find.byKey(const Key('name-field')), 'Kenji');
    await tester.pump();
    await tester.tap(find.byKey(const Key('name-submit')));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('join-submit')), findsNothing, reason: 'le serveur peut rendre une partie');
    h.socket.open();
    await tester.pumpAndSettle();
    expect(find.text('K7P2QX'), findsOneWidget);
    await tester.tap(find.byKey(const Key('join-submit')));
    await tester.pumpAndSettle();
    expect(h.socket.sentOf<JoinRoom>().single.code, 'K7P2QX');
    expect(find.byKey(const Key('join-submit')), findsNothing);
  });

  testWidgets('invitation : attend la fin de la partie et le résultat', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    h.links.add(Uri.parse('https://exemple.fr/?code=K7P2QX'));
    await tester.pump();
    expect(h.socket.sentOf<LeaveRoom>(), isEmpty);
    expect(find.byKey(const Key('ask-button')), findsOneWidget);
    h.socket.receive('game_over', {'winnerId': 'me', 'reason': 'correct_guess', 'opponentCharacterId': 'c7'});
    await tester.pumpAndSettle();
    expect(h.socket.sentOf<LeaveRoom>(), isEmpty, reason: 'le résultat d’abord');
    expect(find.byKey(const Key('join-submit')), findsNothing);
    await tester.ensureVisible(find.text('Retour à l’accueil'));
    await tester.tap(find.text('Retour à l’accueil'));
    await tester.pumpAndSettle();
    expect(h.socket.sentOf<LeaveRoom>(), hasLength(1));
    expect(find.byKey(const Key('join-submit')), findsOneWidget);
    await tester.tap(find.text('Annuler'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('join-submit')), findsNothing);

    // Ma propre salle : le lien n'y change rien.
    await tester.tap(find.text('Créer une partie privée'));
    h.socket.receive('room_created', {'code': 'MONCOD'});
    h.links.add(Uri.parse('animewho://p/MONCOD'));
    await tester.pump();
    expect(h.socket.sentOf<LeaveRoom>(), hasLength(1));
  });

  testWidgets('départage au temps rechargé : temps affichés même si l’adversaire est parti', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
    h.socket.receive('state_sync', {'room': {
      'code': 'OLD123', 'phase': 'ended', 'mode': 'quick', 'characters': boardJson(), 'myCharacterId': 'c1',
      'players': [{'id': 'me', 'name': 'Moi', 'lives': 3}], 'myEliminatedIds': <String>[],
      'opponentReady': true, 'opponentConnected': false, 'opponentName': 'Rival', 'log': <Object>[],
      'timer': {'actingPlayerId': null, 'msLeft': null}, 'winnerId': 'me', 'gameOverReason': 'tiebreak_time',
      'turnMs': {'me': 61200, 'opp': 65900},
    }});
    await tester.pumpAndSettle();
    expect(find.textContaining('61 s'), findsOneWidget);
    expect(find.textContaining('66 s'), findsOneWidget);
  });

  testWidgets('code : coller le lien entier', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await tester.tap(find.text('Rejoindre avec un code'));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('join-code-field')), 'https://exemple.fr/?code=abc234');
    await tester.pump();
    expect(find.text('ABC234'), findsOneWidget);
    await tester.tap(find.byKey(const Key('join-submit')));
    await tester.pump();
    expect(h.socket.sentOf<JoinRoom>().single.code, 'ABC234');
  });

  testWidgets('version dépassée : le bouton ouvre la fiche du store', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'}, online: false);
    h.socket.push(const ConnectErrorEvent('app_outdated', userMessage: 'Trop vieux.', refused: true));
    await tester.pump();
    expect(find.text('Trop vieux.'), findsOneWidget);
    h.openUrlWorks = false;
    await tester.tap(find.byKey(const Key('update-app')));
    await tester.pump();
    expect(h.openedUrls.single, contains('com.animewho.app'));
    expect(find.textContaining('Impossible d’ouvrir le store'), findsOneWidget);
  });

  testWidgets('serveur injoignable au lancement : dit après deux secondes', (tester) async {
    await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'}, online: false);
    expect(find.byKey(const Key('connection-pill')), findsNothing);
    await tester.pump(const Duration(seconds: 3));
    expect(find.text('Connexion au serveur…'), findsOneWidget);
  });

  testWidgets('partie annulée : fin neutre, sans revanche ni gain', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    h.socket.receive('session', {'token': 'S' * 32, 'playerId': 'me'});
    h.socket.receive('room_joined', {'code': 'R1', 'phase': 'selection', ..._players(), 'characters': boardJson(), 'mode': 'quick'});
    await tester.pump();
    h.socket.receive('opponent_left', {'cancelled': true, 'opponentCharacterId': null});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('PARTIE ANNULÉE'), findsOneWidget);
    expect(find.textContaining('VICTOIRE'), findsNothing);
    expect(find.textContaining('Éclats gagnés'), findsNothing);
    expect(find.byKey(const Key('rematch')), findsNothing);
    expect(find.byKey(const Key('opponent-menu')), findsOneWidget);
  });

  testWidgets('abandon : le personnage de l’adversaire est révélé', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    h.socket.receive('opponent_left', {'cancelled': false, 'opponentCharacterId': 'c7'});
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('VICTOIRE PAR ABANDON'), findsOneWidget);
    expect(find.byKey(const Key('revealed-card')), findsOneWidget);
    expect(find.byKey(const Key('rematch')), findsNothing);
  });

  testWidgets('réponse à ma question libre, question de l’adversaire, tri depuis l’historique', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    Map<String, dynamic> qna(String asker, {String? question, String? value}) => {
          'type': 'qna', 'question': question, 'verified': question == null,
          'attribute': question == null ? 'eyeColor' : null, 'value': value,
          'answer': 'yes', 'askerId': asker, 'currentTurnPlayerId': asker == 'me' ? 'opp' : 'me',
        };
    h.socket.receive('question_answered', qna('me', question: 'Porte-t-il un chapeau ?'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 500));
    expect(find.text('« Porte-t-il un chapeau ? »\nRéponse : OUI'), findsOneWidget);
    expect(find.text('Les écarter'), findsNothing, reason: 'une réponse libre peut être fausse');

    h.socket.receive('question_answered', qna('opp', value: 'green'));
    await tester.pump();
    expect(find.byKey(const Key('opponent-move')), findsOneWidget);
    expect(find.textContaining('les yeux verts'), findsOneWidget);

    h.socket.receive('question_answered', qna('me', value: 'red'));
    await tester.pump();
    // Le message a disparu : l'historique garde l'action.
    scaffoldMessengerKey.currentState?.removeCurrentSnackBar();
    await tester.pump();
    await tester.tap(find.byTooltip('Historique'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Écarter 16 personnages'));
    await tester.pump();
    expect(h.socket.sentOf<SyncEliminations>().last.eliminatedIds, hasLength(16));
    expect(find.textContaining('Écarter 16'), findsNothing);
  });

  testWidgets('question reçue sur un petit écran couché : réponses toujours visibles', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h, turn: 'opp');
    tester.view.physicalSize = const Size(1760, 990); // 640 × 360
    h.socket.receive('question_asked', {'question': 'Très longue question ' * 9, 'askerId': 'opp'});
    await tester.pump();
    final button = tester.getRect(find.byKey(const Key('answer-yes')));
    expect(button.bottom, lessThanOrEqualTo(360));
    // Mes traits sont sous les yeux au moment de répondre.
    expect(find.byType(TraitDetails), findsOneWidget);
  });

  testWidgets('en attente d’une réponse : adversaire déconnecté annoncé, on peut partir', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    h.socket.receive('awaiting_answer', {'question': 'Un chapeau ?'});
    h.socket.receive('opponent_disconnected', {'graceSeconds': 45});
    await tester.pump();
    expect(find.byKey(const Key('awaiting-disconnected')), findsOneWidget);
    await tester.tap(find.byTooltip('Abandonner la partie').last);
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    await tester.tap(find.text('Abandonner'));
    await tester.pump();
    expect(h.socket.sentOf<LeaveRoom>(), hasLength(1));
  });

  testWidgets('appui long : fiche du personnage, sans l’écarter', (tester) async {
    final h = await pumpApp(tester, stored: {StoreKeys.playerName: 'Moi'});
    await startGame(tester, h);
    await tester.longPress(find.text('Héros E'));
    await tester.pumpAndSettle();
    expect(find.byType(TraitDetails), findsOneWidget);
    expect(h.socket.sentOf<SyncEliminations>(), isEmpty);
  });
}
