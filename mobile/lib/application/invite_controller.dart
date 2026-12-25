import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/invite.dart';
import 'providers.dart';

/// Code d'un lien d'invitation ouvert, gardé jusqu'à ce que le joueur rejoigne
/// la salle ou refuse : l'écran d'âge, le pseudo ou une partie en cours peuvent
/// passer avant.
class InviteController extends Notifier<String?> {
  @override
  String? build() {
    final sub = ref.watch(inviteLinksProvider).listen((uri) {
      final code = inviteCodeFromUri(uri);
      if (code != null) state = code;
    }, onError: (_) {});
    ref.onDispose(sub.cancel);
    return null;
  }

  void clear() => state = null;
}

final inviteControllerProvider = NotifierProvider<InviteController, String?>(InviteController.new);
