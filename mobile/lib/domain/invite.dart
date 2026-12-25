/// Invitations : code de salle (6 lettres ou chiffres) et liens qui le portent.
library;

const int kRoomCodeLength = 6;

/// Lien à partager, au format du site (`<site>/?code=ABC234`). null si
/// l'adresse du site n'est pas configurée : on ne partage alors que le code.
String? inviteLink(String webUrl, String code) => webUrl.isEmpty ? null : '$webUrl/?code=$code';

/// Code porté par un lien d'invitation (`animewho://p/CODE` ou `…/?code=CODE`),
/// null si ce n'en est pas un.
String? inviteCodeFromUri(Uri uri) {
  final raw = uri.scheme == 'animewho' && uri.host == 'p' && uri.pathSegments.isNotEmpty
      ? uri.pathSegments.first
      : uri.queryParameters['code'];
  if (raw == null) return null;
  final code = _clean(raw);
  return code.length == kRoomCodeLength ? code : null;
}

/// Ce que le joueur tape ou colle : un code, ou le lien (ou le message) entier.
String normalizeInviteInput(String input) {
  final link = RegExp(r'(?:[?&]code=|animewho://p/)([A-Za-z0-9]+)', caseSensitive: false).firstMatch(input)?.group(1);
  final code = _clean(link ?? input);
  if (code.length <= kRoomCodeLength) return code;
  // Un message sans lien : le code y est un mot à part, en majuscules.
  final word = RegExp('\\b[A-Z0-9]{$kRoomCodeLength}\\b').allMatches(input).lastOrNull?.group(0);
  return word ?? code.substring(0, kRoomCodeLength);
}

String _clean(String raw) => raw.replaceAll(RegExp('[^A-Za-z0-9]'), '').toUpperCase();
