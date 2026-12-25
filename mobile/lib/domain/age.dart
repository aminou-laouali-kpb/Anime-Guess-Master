/// Tranche d'âge déduite de l'écran d'âge. Seule la tranche et, pour les
/// mineurs, le mois où elle change sont gardés : jamais la date de naissance
/// d'un adulte, et rien n'est envoyé au serveur.
enum AgeCategory {
  /// Moins de 13 ans : l'app n'est pas utilisable.
  under13,

  /// 13 à 15 ans : questions vérifiées par défaut, pubs pour mineurs, pas d'ATT.
  teen,

  /// 16 ans et plus.
  adult,
}

class AgeRecord {
  const AgeRecord(this.category, {this.changesAt});
  final AgeCategory category;

  /// Mois (année × 12 + mois - 1) où la tranche suivante commence.
  final int? changesAt;

  static const _teenAt = 13 * 12;
  static const _adultAt = 16 * 12;
  static int _month(DateTime d) => d.year * 12 + d.month - 1;

  /// Sans le jour de naissance, l'âge n'est sûr que le mois SUIVANT
  /// l'anniversaire.
  factory AgeRecord.fromBirth({required int year, required int month, required DateTime now}) =>
      AgeRecord._from(year * 12 + month, _month(now));

  /// [origin] : premier mois où l'âge « 0 an » est certain.
  factory AgeRecord._from(int origin, int now) {
    if (now >= origin + _adultAt) return const AgeRecord(AgeCategory.adult);
    return now >= origin + _teenAt
        ? AgeRecord(AgeCategory.teen, changesAt: origin + _adultAt)
        : AgeRecord(AgeCategory.under13, changesAt: origin + _teenAt);
  }

  /// Tranche à la date [now] (un joueur grandit entre deux lancements).
  AgeRecord at(DateTime now) => switch (category) {
        AgeCategory.adult => this,
        AgeCategory.teen => AgeRecord._from(changesAt! - _adultAt, _month(now))._notYoungerThan(this),
        AgeCategory.under13 => AgeRecord._from(changesAt! - _teenAt, _month(now)),
      };

  /// Une horloge reculée ne fait pas redevenir plus jeune.
  AgeRecord _notYoungerThan(AgeRecord other) => category.index < other.category.index ? other : this;

  String encode() => changesAt == null ? category.name : '${category.name}|$changesAt';

  static AgeRecord? decode(String? raw) {
    if (raw == null) return null;
    final parts = raw.split('|');
    final category = AgeCategory.values.where((c) => c.name == parts.first).firstOrNull;
    if (category == AgeCategory.adult) return const AgeRecord(AgeCategory.adult);
    final changesAt = parts.length == 2 ? int.tryParse(parts[1]) : null;
    return category == null || changesAt == null ? null : AgeRecord(category, changesAt: changesAt);
  }
}
