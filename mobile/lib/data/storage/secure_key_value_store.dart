import 'dart:async';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'key_value_store.dart';

/// Accès brut au trousseau (interface pour les tests).
abstract class SecretVault {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
  Future<void> delete(String key);
}

/// Android Keystore / iOS Keychain. Côté iOS, les valeurs ne quittent pas
/// l'appareil (ni iCloud ni sauvegarde).
class PlatformVault implements SecretVault {
  const PlatformVault();
  static const _storage = FlutterSecureStorage(
    iOptions: IOSOptions(accessibility: KeychainAccessibility.first_unlock_this_device),
  );

  @override
  Future<String?> read(String key) => _storage.read(key: key);
  @override
  Future<void> write(String key, String value) => _storage.write(key: key, value: value);
  @override
  Future<void> delete(String key) => _storage.delete(key: key);
}

/// Range les jetons secrets dans le trousseau et le reste dans [_base]. Les
/// secrets sont lus une fois à l'ouverture, donc [getString] reste synchrone.
///
/// Trousseau en panne : le jeton va dans [_base] (comme avant), et sera déplacé
/// au prochain lancement où le trousseau répond.
///
/// Exception : un jeton de profil déjà rangé mais illisible ce jour-là. Celui que
/// le serveur donne à la place reste en mémoire, sinon il écraserait le profil du
/// joueur (statistiques, Éclats) pour une panne passagère. On renonce à l'ancien
/// après [_maxUnreadableLaunches] lancements de suite.
class SecureKeyValueStore implements KeyValueStore {
  SecureKeyValueStore._(this._base, this._vault);

  final KeyValueStore _base;
  final SecretVault _vault;
  final Map<String, String> _secrets = {};

  /// Écritures l'une après l'autre : la dernière valeur doit gagner.
  Future<void> _queue = Future.value();

  static const secretKeys = {StoreKeys.sessionToken, StoreKeys.profileToken};
  static const _timeout = Duration(seconds: 3);
  static const _maxUnreadableLaunches = 3;
  bool _profileUnreadable = false;

  static Future<SecureKeyValueStore> open(KeyValueStore base, {SecretVault vault = const PlatformVault()}) async {
    final store = SecureKeyValueStore._(base, vault);
    await Future.wait([for (final key in secretKeys) store._load(key)]);
    return store;
  }

  Future<void> _load(String key) async {
    // Une valeur restée dans [_base] est la plus récente : ancienne version de
    // l'app, ou trousseau en panne la dernière fois.
    final pending = _base.getString(key);
    if (pending != null) {
      await setString(key, pending);
      return;
    }
    for (var attempt = 0; attempt < 2; attempt++) {
      try {
        final value = await _vault.read(key).timeout(_timeout);
        if (value != null) _secrets[key] = value;
        if (key == StoreKeys.profileToken) await _markVaulted(value != null);
        return;
      } catch (_) {
        // Passager, ou perdu pour de bon (sauvegarde d'un autre appareil, clé effacée).
      }
    }
    final failures = int.tryParse(_base.getString(StoreKeys.vaultedProfile) ?? '');
    if (key != StoreKeys.profileToken || failures == null) return;
    if (failures + 1 >= _maxUnreadableLaunches) return _markVaulted(false);
    _profileUnreadable = true;
    await _base.setString(StoreKeys.vaultedProfile, '${failures + 1}');
  }

  Future<void> _markVaulted(bool vaulted) =>
      vaulted ? _base.setString(StoreKeys.vaultedProfile, '0') : _base.remove(StoreKeys.vaultedProfile);

  @override
  String? getString(String key) => secretKeys.contains(key) ? _secrets[key] : _base.getString(key);

  @override
  Future<void> setString(String key, String value) {
    if (!secretKeys.contains(key)) return _base.setString(key, value);
    _secrets[key] = value;
    if (key == StoreKeys.profileToken && _profileUnreadable) return Future.value();
    return _enqueue(() async {
      try {
        await _vault.write(key, value).timeout(_timeout);
        await _base.remove(key);
        if (key == StoreKeys.profileToken) await _markVaulted(true);
      } catch (_) {
        await _base.setString(key, value);
      }
    });
  }

  @override
  Future<void> remove(String key) {
    if (!secretKeys.contains(key)) return _base.remove(key);
    _secrets.remove(key);
    if (key == StoreKeys.profileToken) _profileUnreadable = false;
    return _enqueue(() async {
      await _base.remove(key);
      if (key == StoreKeys.profileToken) await _markVaulted(false);
      try {
        await _vault.delete(key).timeout(_timeout);
      } catch (_) {}
    });
  }

  Future<void> _enqueue(Future<void> Function() task) => _queue = _queue.then((_) => task());
}
