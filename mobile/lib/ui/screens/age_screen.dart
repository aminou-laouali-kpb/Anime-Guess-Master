import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../../application/age_controller.dart';
import '../../application/providers.dart';
import '../../l10n/app_localizations.dart';
import '../theme.dart';

/// Premier écran du premier lancement. Neutre : ne dit pas quel âge il faut
/// avoir et ne présélectionne rien (recommandations de Google Play et de la FTC).
class AgeScreen extends ConsumerStatefulWidget {
  const AgeScreen({super.key});

  @override
  ConsumerState<AgeScreen> createState() => _AgeScreenState();
}

class _AgeScreenState extends ConsumerState<AgeScreen> {
  int? _month;
  int? _year;

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    final now = ref.read(clockProvider)();
    final monthNames = DateFormat.MMMM(Localizations.localeOf(context).languageCode);
    // Mois à venir de l'année en cours : pas une date de naissance.
    final future = _year == now.year && _month != null && _month! > now.month;
    final complete = _month != null && _year != null && !future;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text(l.ageTitle, textAlign: TextAlign.center, style: Theme.of(context).textTheme.headlineMedium),
                const SizedBox(height: 12),
                Text(l.ageBody, textAlign: TextAlign.center, style: const TextStyle(color: AppColors.mutedForeground)),
                const SizedBox(height: 28),
                DropdownButtonFormField<int>(
                  key: const Key('age-month'),
                  initialValue: _month,
                  decoration: InputDecoration(labelText: l.ageMonth),
                  items: [
                    for (var m = 1; m <= 12; m++)
                      DropdownMenuItem(value: m, child: Text(monthNames.format(DateTime(2000, m)))),
                  ],
                  onChanged: (v) => setState(() => _month = v),
                ),
                const SizedBox(height: 14),
                DropdownButtonFormField<int>(
                  key: const Key('age-year'),
                  initialValue: _year,
                  menuMaxHeight: 400,
                  decoration: InputDecoration(labelText: l.ageYear),
                  items: [
                    for (var y = now.year; y >= now.year - 110; y--) DropdownMenuItem(value: y, child: Text('$y')),
                  ],
                  onChanged: (v) => setState(() => _year = v),
                ),
                const SizedBox(height: 28),
                FilledButton(
                  key: const Key('age-continue'),
                  onPressed: complete
                      ? () => ref.read(ageControllerProvider.notifier).submitBirth(year: _year!, month: _month!)
                      : null,
                  child: Text(l.continueLabel),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Moins de 13 ans : l'app s'arrête ici, à ce lancement et aux suivants.
class AgeRefusedScreen extends StatelessWidget {
  const AgeRefusedScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final l = AppLocalizations.of(context);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Column(children: [
                const Icon(Icons.lock_clock_outlined, size: 56, color: AppColors.mutedForeground),
                const SizedBox(height: 16),
                Text(l.ageRefusedTitle,
                    key: const Key('age-refused'),
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.headlineSmall),
                const SizedBox(height: 12),
                Text(l.ageRefusedBody, textAlign: TextAlign.center),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
