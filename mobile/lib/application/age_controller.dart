import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/storage/key_value_store.dart';
import '../domain/age.dart';
import 'providers.dart';

/// Écran d'âge : null = pas encore répondu. Rien (socket, API, SDK) ne démarre
/// tant que la tranche n'est pas connue et autorisée (voir `AgeGate`).
class AgeController extends Notifier<AgeCategory?> {
  @override
  AgeCategory? build() {
    final stored = AgeRecord.decode(ref.read(keyValueStoreProvider).getString(StoreKeys.age));
    if (stored == null) return null;
    final current = stored.at(ref.read(clockProvider)());
    if (current.category != stored.category) _save(current);
    return current.category;
  }

  void submitBirth({required int year, required int month}) {
    // Une réponse enregistrée est définitive : pas de deuxième essai.
    if (state != null) return;
    final record = AgeRecord.fromBirth(year: year, month: month, now: ref.read(clockProvider)());
    _save(record);
    state = record.category;
  }

  void _save(AgeRecord record) {
    final store = ref.read(keyValueStoreProvider);
    unawaited(store.setString(StoreKeys.age, record.encode()));
    // Moins de 16 ans : pas de question libre par défaut (modifiable ensuite).
    if (record.category == AgeCategory.teen && store.getString(StoreKeys.verifiedOnly) == null) {
      unawaited(store.setString(StoreKeys.verifiedOnly, '1'));
    }
  }
}

final ageControllerProvider = NotifierProvider<AgeController, AgeCategory?>(AgeController.new);
