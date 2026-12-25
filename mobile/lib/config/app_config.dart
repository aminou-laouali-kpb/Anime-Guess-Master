import 'package:flutter/foundation.dart';

/// Configuration fixée à la compilation par `--dart-define`.
///
/// Exemples :
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.20:8080
///   flutter run --dart-define=ENABLE_ADMOB=true
///   flutter run --dart-define=REVENUECAT_GOOGLE_KEY=goog_xxx
class AppConfig {
  const AppConfig({
    required this.apiBaseUrl,
    required this.enableAdMob,
    required this.revenueCatAppleKey,
    required this.revenueCatGoogleKey,
    required this.verboseAnalytics,
    this.webUrl = '',
    this.androidStoreUrl = defaultAndroidStoreUrl,
    this.iosStoreUrl = '',
  });

  /// Adresse du serveur de jeu (HTTP + Socket.IO), sans « / » final.
  final String apiBaseUrl;

  /// true : vraies publicités AdMob (IDs de TEST tant que les vrais ne sont pas
  /// renseignés dans `AdUnitIds`). false (défaut) : publicités factices.
  final bool enableAdMob;

  /// Clés publiques RevenueCat. Vides : boutique factice (aucun vrai achat).
  final String revenueCatAppleKey;
  final String revenueCatGoogleKey;

  /// Affiche les événements analytics dans la console.
  final bool verboseAnalytics;

  /// Adresse du site (client web), sans « / » final, pour les liens
  /// d'invitation. Vide : on ne partage que le code.
  final String webUrl;

  /// Fiches des stores (bouton « Mettre à jour »). L'adresse App Store n'existe
  /// qu'une fois la fiche créée : vide, le bouton est masqué sur iOS.
  final String androidStoreUrl;
  final String iosStoreUrl;

  String storeUrl(TargetPlatform platform) => switch (platform) {
        TargetPlatform.android => androidStoreUrl,
        TargetPlatform.iOS => iosStoreUrl,
        _ => '',
      };

  /// L'`applicationId` Android (android/app/build.gradle.kts).
  static const defaultAndroidStoreUrl = 'https://play.google.com/store/apps/details?id=com.animewho.app';

  /// TODO(prod) : remplacer par l'adresse définitive du serveur (HTTPS).
  static const productionPlaceholderUrl = 'https://api.animewho.app';

  /// Adresse de la machine hôte vue depuis l'émulateur Android.
  static const androidEmulatorHostUrl = 'http://10.0.2.2:8080';

  static const _apiBaseUrlDefine = String.fromEnvironment('API_BASE_URL');

  static AppConfig fromEnvironment() => AppConfig(
        apiBaseUrl: resolveApiBaseUrl(
          define: _apiBaseUrlDefine,
          isDebug: kDebugMode,
          isWeb: kIsWeb,
          platform: defaultTargetPlatform,
        ),
        enableAdMob: const bool.fromEnvironment('ENABLE_ADMOB'),
        revenueCatAppleKey: const String.fromEnvironment('REVENUECAT_APPLE_KEY'),
        revenueCatGoogleKey: const String.fromEnvironment('REVENUECAT_GOOGLE_KEY'),
        verboseAnalytics: const bool.fromEnvironment('VERBOSE_ANALYTICS', defaultValue: kDebugMode),
        webUrl: _withoutTrailingSlash(const String.fromEnvironment('WEB_URL')),
        androidStoreUrl: const String.fromEnvironment('ANDROID_STORE_URL', defaultValue: defaultAndroidStoreUrl),
        iosStoreUrl: const String.fromEnvironment('IOS_STORE_URL'),
      );

  static String _withoutTrailingSlash(String raw) {
    final url = raw.trim();
    return url.endsWith('/') ? url.substring(0, url.length - 1) : url;
  }

  /// Règle : `API_BASE_URL` si fourni ; sinon 10.0.2.2:8080 en debug Android
  /// (émulateur) ; sinon l'URL de production.
  static String resolveApiBaseUrl({
    required String define,
    required bool isDebug,
    required bool isWeb,
    required TargetPlatform platform,
  }) {
    final raw = define.trim().isNotEmpty
        ? define.trim()
        : (isDebug && !isWeb && platform == TargetPlatform.android)
            ? androidEmulatorHostUrl
            : productionPlaceholderUrl;
    return _withoutTrailingSlash(raw);
  }

  /// Version envoyée au serveur (`auth.appVersion`, contrôle MIN_MOBILE_VERSION).
  /// Doit rester égale à `version:` de pubspec.yaml (vérifié par un test).
  static const appVersion = '1.0.0';

  /// Chemin Socket.IO du serveur (monté sous /api, voir server.ts).
  static const socketPath = '/api/socket.io';
}
