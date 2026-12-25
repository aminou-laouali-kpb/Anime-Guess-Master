import 'dart:convert';
import 'dart:io';

import 'package:animewho/app.dart';
import 'package:animewho/application/age_controller.dart';
import 'package:animewho/application/monetization_controller.dart';
import 'package:animewho/config/app_config.dart';
import 'package:animewho/data/monetization/ads_service.dart';
import 'package:animewho/data/storage/key_value_store.dart';
import 'package:animewho/data/storage/secure_key_value_store.dart';
import 'package:animewho/domain/age.dart';
import 'package:animewho/domain/invite.dart';
import 'package:animewho/domain/models/character.dart';
import 'package:animewho/domain/models/protocol_models.dart';
import 'package:animewho/l10n/trait_labels.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart' show Locale;
import 'package:flutter_test/flutter_test.dart';

import '../helpers/fakes.dart';

class FakeVault implements SecretVault {
  final Map<String, String> values = {};
  bool broken = false;
  void _check() {
    if (broken) throw Exception('InvalidKeyException');
  }

  @override
  Future<String?> read(String key) async {
    _check();
    return values[key];
  }

  @override
  Future<void> write(String key, String value) async {
    _check();
    values[key] = value;
  }

  @override
  Future<void> delete(String key) async {
    _check();
    values.remove(key);
  }
}

void main() {
  group('âge', () {
    AgeCategory at(int y, int m, DateTime now) => AgeRecord.fromBirth(year: y, month: m, now: now).category;

    test('sans le jour, l’anniversaire ne compte que le mois suivant', () {
      expect(at(2014, 6, DateTime(2027, 6, 30)), AgeCategory.under13);
      expect(at(2014, 6, DateTime(2027, 7, 1)), AgeCategory.teen);
      expect(at(2011, 6, DateTime(2027, 6, 30)), AgeCategory.teen);
      expect(at(2011, 6, DateTime(2027, 7, 1)), AgeCategory.adult);
      expect(at(2014, 12, DateTime(2027, 12, 31)), AgeCategory.under13);
      expect(at(2014, 12, DateTime(2028, 1, 1)), AgeCategory.teen);
    });

    test('réévalué quand le joueur grandit ; rien de plus gardé pour un adulte', () {
      final child = AgeRecord.decode(AgeRecord.fromBirth(year: 2015, month: 3, now: DateTime(2027, 1)).encode())!;
      expect(child.category, AgeCategory.under13);
      expect(child.at(DateTime(2028, 3)).category, AgeCategory.under13);
      final teen = child.at(DateTime(2028, 4));
      expect(teen.category, AgeCategory.teen);
      expect(AgeRecord.decode(teen.encode())!.at(DateTime(2031, 4)).category, AgeCategory.adult);
      expect(teen.at(DateTime(2020)).category, AgeCategory.teen, reason: 'horloge reculée');
      expect(AgeRecord.fromBirth(year: 1990, month: 3, now: DateTime(2027)).encode(), 'adult');
      expect(AgeRecord.decode('n’importe quoi'), isNull);
      expect(AgeRecord.decode('teen'), isNull);
    });

    test('13-15 ans : questions vérifiées par défaut, sans écraser un choix', () {
      final h = TestHarness(age: null, clock: () => DateTime(2027));
      final c = h.container();
      addTearDown(c.dispose);
      c.read(ageControllerProvider.notifier).submitBirth(year: 2012, month: 5);
      expect(h.store.getString(StoreKeys.verifiedOnly), '1');
      final chosen = TestHarness(age: null, clock: () => DateTime(2027), stored: {StoreKeys.verifiedOnly: '0'});
      final c2 = chosen.container();
      addTearDown(c2.dispose);
      c2.read(ageControllerProvider.notifier).submitBirth(year: 2012, month: 5);
      expect(chosen.store.getString(StoreKeys.verifiedOnly), '0');
    });

    test('la réponse est définitive', () {
      final h = TestHarness(age: null, clock: () => DateTime(2027));
      final c = h.container();
      addTearDown(c.dispose);
      final ctrl = c.read(ageControllerProvider.notifier);
      ctrl.submitBirth(year: 2020, month: 5);
      ctrl.submitBirth(year: 1990, month: 5);
      expect(c.read(ageControllerProvider), AgeCategory.under13);
    });

    for (final (age, underAge) in [('teen|99999', true), ('adult', false)]) {
      test('pubs ($age) : marqueur ${underAge ? 'posé, jamais d’ATT' : 'absent'}', () async {
        final h = TestHarness(age: age);
        final c = h.container();
        addTearDown(c.dispose);
        final m = c.read(monetizationControllerProvider.notifier);
        await m.startup();
        expect(h.ads.consentUnderAge, underAge);
        expect(h.ads.initializedUnderAge, underAge);
        for (var i = 0; i < 4; i++) {
          await m.onGameFinished(gameRef: '$i', mode: RoomMode.quick, won: true);
        }
        expect(c.read(monetizationControllerProvider).trackingPromptPending, !underAge);
        expect(h.ads, isA<FakeAdsService>());
      });
    }
  });

  group('jetons dans le trousseau', () {
    test('migrés depuis les préférences, relus de façon synchrone', () async {
      final base = InMemoryStore({StoreKeys.profileToken: 'P1', StoreKeys.playerName: 'Moi'});
      final vault = FakeVault();
      final store = await SecureKeyValueStore.open(base, vault: vault);
      expect(store.getString(StoreKeys.profileToken), 'P1');
      expect(store.getString(StoreKeys.playerName), 'Moi');
      expect(vault.values, {StoreKeys.profileToken: 'P1'});
      expect(base.getString(StoreKeys.profileToken), isNull, reason: 'plus en clair');
      await store.setString(StoreKeys.sessionToken, 'S1');
      expect(base.getString(StoreKeys.sessionToken), isNull);
      final reopened = await SecureKeyValueStore.open(base, vault: vault);
      expect(reopened.getString(StoreKeys.sessionToken), 'S1');
      await reopened.remove(StoreKeys.profileToken);
      expect(vault.values.keys, [StoreKeys.sessionToken]);
    });

    test('trousseau en panne : pas de plantage, repli puis migration', () async {
      final base = InMemoryStore();
      final vault = FakeVault()..values[StoreKeys.profileToken] = 'illisible';
      vault.broken = true;
      final store = await SecureKeyValueStore.open(base, vault: vault);
      expect(store.getString(StoreKeys.profileToken), isNull);
      await store.setString(StoreKeys.profileToken, 'P2');
      expect(store.getString(StoreKeys.profileToken), 'P2');
      expect(base.getString(StoreKeys.profileToken), 'P2');
      vault.broken = false;
      final reopened = await SecureKeyValueStore.open(base, vault: vault);
      expect(reopened.getString(StoreKeys.profileToken), 'P2', reason: 'la valeur la plus récente gagne');
      expect(vault.values[StoreKeys.profileToken], 'P2');
      expect(base.getString(StoreKeys.profileToken), isNull);
    });
  });

  group('trousseau illisible par moments', () {
    test('le profil déjà rangé n’est pas remplacé pour une panne passagère', () async {
      final base = InMemoryStore();
      final vault = FakeVault();
      final first = await SecureKeyValueStore.open(base, vault: vault);
      await first.setString(StoreKeys.profileToken, 'MIEN');
      vault.broken = true;
      final bad = await SecureKeyValueStore.open(base, vault: vault);
      vault.broken = false;
      await bad.setString(StoreKeys.profileToken, 'PROVISOIRE');
      expect(bad.getString(StoreKeys.profileToken), 'PROVISOIRE');
      expect(base.getString(StoreKeys.profileToken), isNull);
      final back = await SecureKeyValueStore.open(base, vault: vault);
      expect(back.getString(StoreKeys.profileToken), 'MIEN');
    });

    test('perdu pour de bon : le nouveau profil est gardé au 3e lancement', () async {
      final base = InMemoryStore();
      final vault = FakeVault();
      await (await SecureKeyValueStore.open(base, vault: vault)).setString(StoreKeys.profileToken, 'MIEN');
      vault.broken = true;
      late SecureKeyValueStore store;
      for (var i = 1; i <= 3; i++) {
        store = await SecureKeyValueStore.open(base, vault: vault);
        await store.setString(StoreKeys.profileToken, 'NEUF$i');
      }
      expect((await SecureKeyValueStore.open(base, vault: vault)).getString(StoreKeys.profileToken), 'NEUF3');
    });
  });

  group('invitations', () {
    test('message collé sans lien : le code, pas les premières lettres', () {
      expect(normalizeInviteInput('Viens me défier sur AnimeWho ! Code de la partie : ABC234'), 'ABC234');
      expect(normalizeInviteInput('Come and challenge me on AnimeWho! Game code: ABC234'), 'ABC234');
      expect(normalizeInviteInput('abc-234'), 'ABC234');
      expect(normalizeInviteInput('abc2345'), 'ABC234');
    });

    test('liens reconnus', () {
      expect(inviteCodeFromUri(Uri.parse('animewho://p/abc234')), 'ABC234');
      expect(inviteCodeFromUri(Uri.parse('https://exemple.fr/?code=ABC234')), 'ABC234');
      expect(inviteCodeFromUri(Uri.parse('https://exemple.fr/jeu/?x=1&code=ABC234')), 'ABC234');
      expect(inviteCodeFromUri(Uri.parse('https://exemple.fr/?code=AB')), isNull);
      expect(inviteCodeFromUri(Uri.parse('https://exemple.fr/')), isNull);
      expect(inviteCodeFromUri(Uri.parse('animewho://autre/ABC234')), isNull);
      expect(inviteLink('https://exemple.fr', 'ABC234'), 'https://exemple.fr/?code=ABC234');
      expect(inviteLink('', 'ABC234'), isNull);
    });

    test('collage : code, lien ou message entier', () {
      expect(normalizeInviteInput('abc 234'), 'ABC234');
      expect(normalizeInviteInput('https://exemple.fr/?code=abc234'), 'ABC234');
      expect(normalizeInviteInput('Viens ! Code : ABC234\nhttps://exemple.fr/?code=ABC234'), 'ABC234');
      expect(normalizeInviteInput('animewho://p/ABC234'), 'ABC234');
      expect(normalizeInviteInput('ABC2345'), 'ABC234');
    });
  });

  group('langues', () {
    Map<String, dynamic> arb(String code) =>
        jsonDecode(File('lib/l10n/app_$code.arb').readAsStringSync()) as Map<String, dynamic>;

    test('anglais complet, mêmes paramètres', () {
      final fr = arb('fr'), en = arb('en');
      final keys = fr.keys.where((k) => !k.startsWith('@')).toSet();
      expect(en.keys.where((k) => !k.startsWith('@')).toSet(), keys);
      Set<String> params(Object? s) => RegExp(r'\{(\w+)[},]').allMatches('$s').map((m) => m.group(1)!).toSet();
      for (final k in keys) {
        expect(params(en[k]), params(fr[k]), reason: k);
      }
    });

    test('mêmes traits traduits dans les deux langues', () {
      expect(TraitLabels.of('en'), same(TraitLabels.en));
      expect(TraitLabels.of('de'), same(TraitLabels.fr));
      for (final a in TraitLabels.fr.tables.keys) {
        expect(TraitLabels.en.tables[a]!.keys.toSet(), TraitLabels.fr.tables[a]!.keys.toSet(), reason: a.wire);
      }
      expect(TraitLabels.en.value(VerifiableAttribute.hairColor, 'none'), 'bald');
    });

    test('langue du téléphone, français par défaut', () {
      const supported = [Locale('en'), Locale('fr')];
      expect(resolveAppLocale(const [Locale('en', 'GB')], supported), const Locale('en'));
      expect(resolveAppLocale(const [Locale('de'), Locale('en')], supported), const Locale('en'));
      expect(resolveAppLocale(const [Locale('de')], supported), const Locale('fr'));
      expect(resolveAppLocale(null, supported), const Locale('fr'));
    });
  });

  test('adresse du store : Android par défaut égale à l’applicationId, iOS à fournir', () {
    final config = AppConfig.fromEnvironment();
    final gradle = File('android/app/build.gradle.kts').readAsStringSync();
    final id = RegExp('applicationId = "([^"]+)"').firstMatch(gradle)!.group(1);
    expect(config.storeUrl(TargetPlatform.android), 'https://play.google.com/store/apps/details?id=$id');
    expect(config.storeUrl(TargetPlatform.iOS), isEmpty);
  });
}
