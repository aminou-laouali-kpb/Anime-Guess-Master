import 'dart:ui' show PlatformDispatcher;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app.dart';
import 'application/providers.dart';
import 'data/storage/key_value_store.dart';
import 'data/storage/secure_key_value_store.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // La grille de 24 cartes n'a pas la place en paysage sur un téléphone.
  final display = PlatformDispatcher.instance.implicitView?.display;
  if (display != null && display.size.shortestSide / display.devicePixelRatio < 600) {
    await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp, DeviceOrientation.portraitDown]);
  }
  final store = await SecureKeyValueStore.open(await SharedPreferencesStore.open());
  runApp(
    ProviderScope(
      overrides: [keyValueStoreProvider.overrideWithValue(store)],
      child: const AnimeWhoApp(),
    ),
  );
}
