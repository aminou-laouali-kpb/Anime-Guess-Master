import 'dart:async';
import 'dart:convert';
import 'dart:ui' show Rect;

import 'package:app_links/app_links.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../config/app_config.dart';
import '../data/api/account_api.dart';
import '../data/api/api_client.dart';
import '../data/monetization/admob_ads_service.dart';
import '../data/monetization/ads_service.dart';
import '../data/monetization/analytics_service.dart';
import '../data/monetization/purchases_service.dart';
import '../data/monetization/revenuecat_purchases_service.dart';
import '../data/monetization/wallet_repository.dart';
import '../data/socket/game_socket.dart';
import '../data/storage/key_value_store.dart';
import '../domain/monetization/ad_config.dart';
import '../domain/monetization/ad_policy.dart';

// Injection de dépendances. Chaque service est un provider surchargeable :
// `main.dart` branche les vraies implémentations, les tests des faux.

final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

/// Doit être surchargé (ouvert de façon asynchrone dans `main`).
final keyValueStoreProvider = Provider<KeyValueStore>((ref) => InMemoryStore());

/// Horloge injectable (tests des règles de fréquence, chronos).
final clockProvider = Provider<DateTime Function()>((ref) => DateTime.now);

/// Liens ouverts par le système (invitations), le premier compris.
final inviteLinksProvider = Provider<Stream<Uri>>((ref) => AppLinks().uriLinkStream);

/// Feuille de partage du système. [origin] : d'où elle s'ouvre (obligatoire sur iPad).
typedef ShareText = Future<void> Function(String text, {Rect? origin});

final shareTextProvider = Provider<ShareText>(
  (ref) => (text, {origin}) => SharePlus.instance.share(ShareParams(text: text, sharePositionOrigin: origin)),
);

/// Ouvre une adresse dans l'app du store ou le navigateur. false = impossible.
final openUrlProvider = Provider<Future<bool> Function(String url)>(
  (ref) => (url) async {
    try {
      return await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication);
    } catch (_) {
      return false;
    }
  },
);

final gameSocketProvider = Provider<GameSocket>((ref) {
  final config = ref.watch(appConfigProvider);
  final store = ref.watch(keyValueStoreProvider);
  final socket = SocketIoGameSocket(
    baseUrl: config.apiBaseUrl,
    // Contrat serveur : docs/mobile/SERVER_CHANGES.md §1.1. Relu à chaque
    // (re)connexion, donc toujours à jour (jetons, joueurs bloqués…).
    auth: () => mobileHandshake(store),
  );
  ref.onDispose(socket.dispose);
  return socket;
});

/// Champs `auth` du handshake Socket.IO.
Map<String, Object?> mobileHandshake(KeyValueStore store) {
  final platform = kIsWeb
      ? null
      : switch (defaultTargetPlatform) {
          TargetPlatform.iOS => 'ios',
          TargetPlatform.android => 'android',
          _ => null,
        };
  List<String> blockedKeys() {
    final raw = store.getString(StoreKeys.blockedPlayers);
    if (raw == null) return const [];
    try {
      return [
        for (final e in jsonDecode(raw) as List)
          if (e is Map && e['key'] is String) e['key'] as String,
      ].take(200).toList();
    } catch (_) {
      return const [];
    }
  }

  return {
    'client': 'mobile',
    'appVersion': AppConfig.appVersion,
    'platform': platform,
    'device': ensureInstallId(store),
    'token': store.getString(StoreKeys.sessionToken),
    'profile': store.getString(StoreKeys.profileToken),
    'blocked': blockedKeys(),
    'verifiedOnly': store.getString(StoreKeys.verifiedOnly) == '1',
  };
}

final apiClientProvider = Provider<ApiClient>((ref) {
  final client = ApiClient(baseUrl: ref.watch(appConfigProvider).apiBaseUrl);
  ref.onDispose(client.close);
  return client;
});

final analyticsProvider = Provider<AnalyticsService>(
  (ref) => ref.watch(appConfigProvider).verboseAnalytics ? const LogAnalyticsService() : const NoopAnalyticsService(),
);

/// AdMob seulement sur Android/iOS ET si `--dart-define=ENABLE_ADMOB=true`.
final adsServiceProvider = Provider<AdsService>((ref) {
  final config = ref.watch(appConfigProvider);
  final mobile = !kIsWeb &&
      (defaultTargetPlatform == TargetPlatform.android || defaultTargetPlatform == TargetPlatform.iOS);
  return config.enableAdMob && mobile ? AdMobAdsService() : FakeAdsService(showBannerPlaceholder: kDebugMode);
});

/// RevenueCat seulement sur Android/iOS avec une clé ; sinon boutique factice.
final purchasesServiceProvider = Provider<PurchasesService>((ref) {
  final config = ref.watch(appConfigProvider);
  if (kIsWeb) return FakePurchasesService();
  final key = switch (defaultTargetPlatform) {
    TargetPlatform.iOS => config.revenueCatAppleKey,
    TargetPlatform.android => config.revenueCatGoogleKey,
    _ => '',
  };
  return key.isEmpty ? FakePurchasesService() : RevenueCatPurchasesService(apiKey: key);
});

/// Portefeuille local (factice / hors-ligne / tests). Le contrôleur de
/// monétisation bascule sur [ServerWalletRepository] au démarrage quand
/// `GET /api/config` annonce `features.wallet` et que `POST /api/me` répond.
final walletRepositoryProvider = Provider<WalletRepository>(
  (ref) => LocalWalletRepository(ref.watch(keyValueStoreProvider)),
);

/// Routes compte / boutique (Bearer = jeton de profil). null = désactivé (tests).
final accountApiProvider = Provider<AccountApi?>((ref) {
  final store = ref.watch(keyValueStoreProvider);
  final api = AccountApi(
    baseUrl: ref.watch(appConfigProvider).apiBaseUrl,
    profileToken: () => store.getString(StoreKeys.profileToken),
  );
  ref.onDispose(api.close);
  return api;
});

/// Valeurs par défaut ; le contrôleur de monétisation applique ensuite
/// `GET /api/config` (TODO : Firebase Remote Config pour l'A/B testing).
final adConfigProvider = Provider<AdConfig>((ref) => const AdConfig());

final adPolicyProvider = Provider<AdPolicy>((ref) => AdPolicy(ref.watch(adConfigProvider)));
