import '../domain/models/character.dart';
import 'app_localizations.dart';

/// Libellés des valeurs de traits (stockées en anglais dans characters.json).
/// Valeur inconnue : le texte d'origine est affiché tel quel.
///
/// Ces tables ne contiennent que des mots génériques (couleurs, espèces…),
/// aucun nom d'œuvre : la valeur du trait « univers » vient du serveur.
/// Une langue = une table et sa sélection dans [TraitLabels.of] (français par défaut).
class TraitLabels {
  const TraitLabels._(this._tables, this._bald, this._agePhrases, this._alignmentPhrases);

  final Map<VerifiableAttribute, Map<String, String>> _tables;
  final String _bald;
  final Map<String, String> _agePhrases;
  final Map<String, String> _alignmentPhrases;

  static TraitLabels of(String languageCode) => switch (languageCode) {
        'en' => en,
        _ => fr,
      };

  static const fr = TraitLabels._(
    {
      VerifiableAttribute.hairColor: {
        'black': 'noirs', 'blonde': 'blonds', 'none': 'aucun', 'brown': 'bruns', 'red': 'roux',
        'green': 'verts', 'orange': 'orange', 'pink': 'roses', 'silver': 'argentés',
        'dark blue': 'bleu foncé', 'yellow': 'jaunes', 'white and red': 'blancs et rouges',
        'pale white': 'blanc pâle', 'white': 'blancs', 'dark green': 'vert foncé',
        'blue': 'bleus', 'light green': 'vert clair', 'purple': 'violets',
      },
      VerifiableAttribute.eyeColor: {
        'blue': 'bleus', 'red': 'rouges', 'dark': 'sombres', 'gray': 'gris', 'black': 'noirs',
        'brown': 'marron', 'green': 'verts', 'yellow': 'jaunes', 'violet': 'violets', 'purple': 'violets',
        'gold': 'dorés', 'golden': 'dorés', 'amber': 'ambrés', 'pale green': 'vert pâle',
        'white': 'blancs', 'teal': 'bleu-vert', 'dark red': 'rouge foncé', 'pink': 'roses',
        'heterochromia': 'vairons',
      },
      VerifiableAttribute.species: {
        // Espèces génériques seulement : une espèce propre à une œuvre
        // s'affiche telle que le serveur l'envoie.
        'human': 'humain', 'demon': 'démon', 'alien': 'extraterrestre',
        'android': 'androïde', 'immortal': 'immortel',
        'half-elf': 'demi-elfe', 'devil': 'diable', 'ghoul': 'goule', 'elf': 'elfe',
        'yokai': 'yokai', 'spirit': 'esprit', 'beastkin': 'hybride animal', 'merfolk': 'peuple marin', 'robot': 'robot', 'cyborg': 'cyborg',
      },
      VerifiableAttribute.gender: {'male': 'homme', 'female': 'femme'},
      VerifiableAttribute.alignment: {
        'hero': 'héros', 'villain': 'méchant', 'antihero': 'anti-héros', 'neutral': 'neutre',
      },
      VerifiableAttribute.role: {'main': 'principal', 'secondary': 'secondaire'},
      VerifiableAttribute.ageRange: {'child': 'enfant', 'teen': 'ado', 'adult': 'adulte', 'elder': 'personne âgée'},
    },
    'chauve',
    {'child': 'un enfant', 'teen': 'un ado', 'adult': 'un adulte', 'elder': 'une personne âgée'},
    {'hero': 'un héros', 'villain': 'un méchant', 'antihero': 'un anti-héros', 'neutral': 'neutre'},
  );

  static const en = TraitLabels._(
    {
      VerifiableAttribute.hairColor: {
        'black': 'black', 'blonde': 'blonde', 'none': 'none', 'brown': 'brown', 'red': 'red',
        'green': 'green', 'orange': 'orange', 'pink': 'pink', 'silver': 'silver',
        'dark blue': 'dark blue', 'yellow': 'yellow', 'white and red': 'white and red',
        'pale white': 'pale white', 'white': 'white', 'dark green': 'dark green',
        'blue': 'blue', 'light green': 'light green', 'purple': 'purple',
      },
      VerifiableAttribute.eyeColor: {
        'blue': 'blue', 'red': 'red', 'dark': 'dark', 'gray': 'grey', 'black': 'black',
        'brown': 'brown', 'green': 'green', 'yellow': 'yellow', 'violet': 'purple', 'purple': 'purple',
        'gold': 'golden', 'golden': 'golden', 'amber': 'amber', 'pale green': 'pale green',
        'white': 'white', 'teal': 'teal', 'dark red': 'dark red', 'pink': 'pink',
        'heterochromia': 'mismatched',
      },
      VerifiableAttribute.species: {
        'human': 'human', 'demon': 'demon', 'alien': 'alien',
        'android': 'android', 'immortal': 'immortal',
        'half-elf': 'half-elf', 'devil': 'devil', 'ghoul': 'ghoul', 'elf': 'elf',
        'yokai': 'yokai', 'spirit': 'spirit', 'beastkin': 'beastkin', 'merfolk': 'merfolk', 'robot': 'robot', 'cyborg': 'cyborg',
      },
      VerifiableAttribute.gender: {'male': 'man', 'female': 'woman'},
      VerifiableAttribute.alignment: {
        'hero': 'hero', 'villain': 'villain', 'antihero': 'antihero', 'neutral': 'neutral',
      },
      VerifiableAttribute.role: {'main': 'main', 'secondary': 'secondary'},
      VerifiableAttribute.ageRange: {'child': 'child', 'teen': 'teenager', 'adult': 'adult', 'elder': 'elderly'},
    },
    'bald',
    {'child': 'a child', 'teen': 'a teenager', 'adult': 'an adult', 'elder': 'elderly'},
    {'hero': 'a hero', 'villain': 'a villain', 'antihero': 'an antihero', 'neutral': 'neutral'},
  );

  /// Libellé de la valeur (boutons de réponse, fiche du personnage).
  String value(VerifiableAttribute attribute, String raw) {
    if (attribute == VerifiableAttribute.universe) return raw;
    if (attribute == VerifiableAttribute.hairColor && raw.toLowerCase() == 'none') return _bald;
    return _tables[attribute]?[raw.toLowerCase()] ?? raw;
  }

  /// Libellé neutre d'un trait pour la fiche (ex. cheveux « aucun »).
  String raw(VerifiableAttribute attribute, String raw) =>
      _tables[attribute]?[raw.toLowerCase()] ?? raw;

  /// Texte complet d'une question vérifiée.
  String question(AppLocalizations l, VerifiableAttribute attribute, String raw) {
    final v = value(attribute, raw);
    return switch (attribute) {
      VerifiableAttribute.hairColor => raw.toLowerCase() == 'none' ? l.qHairBald : l.qHair(v),
      VerifiableAttribute.eyeColor => l.qEyes(v),
      VerifiableAttribute.gender => raw.toLowerCase() == 'female' ? l.qFemale : l.qMale,
      VerifiableAttribute.ageRange => l.qAge(_agePhrases[raw.toLowerCase()] ?? raw),
      VerifiableAttribute.species => l.qSpecies(v),
      VerifiableAttribute.alignment => l.qAlignment(_alignmentPhrases[raw.toLowerCase()] ?? raw),
      VerifiableAttribute.role => l.qRole(v),
      VerifiableAttribute.universe => l.qUniverse(raw),
    };
  }

  /// Nom du trait (onglets de la question vérifiée).
  static String attributeLabel(AppLocalizations l, VerifiableAttribute a) => switch (a) {
        VerifiableAttribute.hairColor => l.attrHair,
        VerifiableAttribute.eyeColor => l.attrEyes,
        VerifiableAttribute.gender => l.attrGender,
        VerifiableAttribute.ageRange => l.attrAge,
        VerifiableAttribute.species => l.attrSpecies,
        VerifiableAttribute.alignment => l.attrAlignment,
        VerifiableAttribute.role => l.attrRole,
        VerifiableAttribute.universe => l.attrUniverse,
      };

  /// Toutes les valeurs connues (le test vérifie qu'elles sont traduites).
  Map<VerifiableAttribute, Map<String, String>> get tables => _tables;
}
