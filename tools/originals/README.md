# AnimeWho Originals : casting original, lots 1 à 3

Ce dossier contient 72 personnages (3 lots de 24, dans 10 univers) 100 % inventés, avec des portraits SVG **générés par code**. On n'a fait appel à aucun illustrateur ni à aucune IA d'image, et aucune ressource externe n'est utilisée. L'objectif est de remplacer à terme les 165 personnages sous droits de `artifacts/api-server/src/data/characters.json` (voir `docs/business-plan/BUSINESS_PLAN.md`, §6).

**Ce dossier est la source** : le jeu utilise la copie exportée par `export.mjs`.

| Fichier | Rôle |
|---|---|
| `characters.originals.json` | Les 72 personnages (champ `lot` : 1, 2 ou 3), au même schéma que `characters.json`, avec deux champs en plus : `bio` et `appearance` |
| `portrait.mjs` | Générateur de portraits SVG (Node pur, déterministe, aucune dépendance) |
| `build.mjs` | Écrit `out/<id>.svg` et la page autonome `out/preview.html` |
| `export.mjs` | Exporte les données et les portraits WebP vers le serveur |
| `check.mjs` | Contrôle l'équilibre de jeu et le schéma, et affiche les répartitions |
| `out/preview.html` | Les 72 cartes regroupées par univers, avec un sommaire en haut : thème sombre, lisible sur mobile, aucun lien externe (versionnée) |
| `preview.png` | Planche des 72 portraits (capture représentative) |

Les fichiers `out/*.svg` sont régénérés et ne sont pas versionnés ; seul `out/preview.html` l'est.

## Régénérer

```bash
node tools/originals/check.mjs   # code de sortie 1 en cas de problème
node tools/originals/build.mjs   # out/*.svg + out/preview.html
```

Il faut Node 18 ou plus, et rien d'autre. Le résultat est identique d'une exécution à l'autre : l'aléatoire, utilisé pour les étoiles, les pétales et de petites variations de mèches, est initialisé à partir de l'`id`.

Pour faire une capture de la page (Chromium est déjà installé dans l'environnement). `preview.png` est, lui, une planche des 72 portraits : une page HTML qui affiche les `out/<id>.svg` en grille de 9 colonnes, capturée de la même façon.

```js
// node capture.cjs
const { chromium } = require('/opt/node-tools/node_modules/playwright');
(async () => {
  const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  await p.goto('file://' + process.cwd() + '/tools/originals/out/preview.html');
  await p.screenshot({ path: 'page.png', fullPage: true }); // capture de travail, à ne pas versionner
  await b.close();
})();
```

## Les 10 univers inventés

Les noms ont été recherchés sur le web en novembre 2026 et ne correspondent à aucune œuvre connue. Cette recherche ne remplace pas l'avis d'un avocat.

| Univers (valeur du trait `anime`) | Thème | Fond | Lot |
|---|---|---|---|
| Académie Vélisande | Académie de magie | Nuit violette, étoiles, cercle magique | 1 |
| Clan des Joncs-Noirs | Ninjas des marais | Vert sombre, roseaux, lune | 1 |
| Équipage du Cirrus Écarlate | Pirates du ciel | Ciel bleu et pêche, nuages | 1 |
| Cité-Néon Okarvo | Ville cyberpunk | Nuit violette, immeubles, néons | 1 |
| Sanctuaire de Mikazune | Esprits et yokai | Rouge, soleil, portique, pétales | 1 |
| Ligue Astrobol | Tournoi de sport futuriste | Stade, projecteurs, tribunes, pelouse | 2 |
| Friches de Morne-Acier | Post-apocalyptique | Ciel de poussière, ruines, soleil | 2 |
| Cour d'Isembrune | Cour royale de fantasy | Bleu nuit, arche, bannières | 2 |
| Abysses de Thalorie | Royaume sous-marin | Bleu profond, rayons, bulles, algues | 2-3 |
| Agence Cadranoir | Détectives, ville rétro | Nuit pluvieuse, réverbère, immeubles | 3 |

Chaque univers compte 7 ou 8 personnages. Les lots 2 et 3 complètent aussi les 5 univers du lot 1.

## Ajouter un personnage

1. Ajouter un objet dans `characters.originals.json` :
   - `id` en kebab-case, unique ;
   - `name`, inventé, à vérifier sur le web (nom complet + « anime ») ;
   - `anime` : un univers existant ou un nouvel univers. Un nouvel univers doit aussi être ajouté dans `UNIVERSES` de `portrait.mjs` pour avoir un fond dédié ; sinon, une couleur est calculée.
   - Traits vérifiables, en minuscules : `gender`, `hairColor`, `eyeColor`, `ageRange`, `species`, `alignment`, `role`. Prendre autant que possible les valeurs déjà traduites (`artifacts/anime-guess-who/src/lib/fr.ts`, `questions.ts`). `check.mjs` liste les valeurs nouvelles.
   - `powers` (tableau, en anglais comme l'existant) et `bio` (une phrase en français).
2. Remplir `appearance`, qui pilote le dessin. Chaque champ est optionnel :

   | Champ | Valeurs |
   |---|---|
   | `skin` | `fair`, `light`, `pale`, `tan`, `brown`, `dark`, `lilac`, `lavender`, `green`, `metal`, `porcelain`, `rose`, `ash`, `aqua`, `seafoam` |
   | `face` | `round`, `oval`, `sharp`, `square` |
   | `hairStyle` | 19 coiffures : `spiky`, `messy`, `short`, `bob`, `long`, `hime`, `wavy`, `ponytail`, `twintails`, `bun`, `buns`, `braid`, `slicked`, `pompadour`, `sidepart`, `topknot`, `curly`, `afro`, `mohawk` (`bald` est automatique si `hairColor` = `none`) |
   | `ears` | `human`, `elf`, `pointed`, `fin` (extraterrestre), `fan` (nageoire en éventail du peuple marin), `robot`, `fox`, `wolf`, `rabbit`, `tanuki`, `cat`, `dog` |
   | `horns` | `oni`, `curved`, `ram`, `small` |
   | `pose` | `front`, `tilt-l`, `tilt-r` (tête inclinée de 7°), `turn-l`, `turn-r` (trois-quarts : traits décalés, œil lointain plus étroit, nez de profil) |
   | `outfit` | `{ "type": robe \| ninja \| kimono \| coat \| uniform \| suit \| jacket \| android \| jersey \| wasteland \| gown \| armor \| tunic \| shell \| trench \| vest, "color": "#hex", "trim": "#hex" }` ; avec `jersey`, le champ `number` d'`appearance` imprime un numéro sur le maillot |
   | `accessories` | `star-pin`, `ribbon`, `tassel`, `flower`, `hairsticks`, `goggles`, `headphones`, `tricorne`, `captain-cap`, `eyepatch`, `round-glasses`, `monocle`, `earring`, `choker`, `scarf`, `facepaint`, `bandage`, `scar`, `beard`, `long-beard`, `mustache`, `fang`, `antennae`, `antenna`, `forehead-gem`, `implant`, `panel-lines`, `visor-band`, `sweatband`, `cap`, `headset`, `tiara`, `crown`, `circlet`, `shell-clip`, `beret`, `fedora`, `tophat`, `jester-hat`, `headscarf`, `freckles`, `scales`, `pearls`, `beads`, `medal`, `whistle`, `gasmask`, `bandana` |

   L'expression dépend de `alignment` : un héros a de grands yeux et un sourire ouvert, un méchant des yeux plissés, des sourcils en V et un rictus, un anti-héros les paupières mi-closes et la bouche plate, un personnage neutre un air calme. Les proportions dépendent de `ageRange` : un enfant a une grosse tête et de grands yeux ; un personnage âgé a de petits yeux, des rides et des sourcils épais.
   Un personnage chauve (`hairColor: "none"`) n'a jamais de barbe ni de moustache : le générateur les retire et `check.mjs` refuse la combinaison, pour que la question « chauve ? » reste évidente.
3. Lancer `check.mjs`, puis `build.mjs`, et relire `out/preview.html`. `check.mjs` vérifie :
   - qu'il n'y a pas de doublon et que deux personnages diffèrent toujours d'au moins 2 traits vérifiables ;
   - qu'aucune valeur n'est portée par un seul personnage, ni par tous sauf un ;
   - que deux prénoms ne sont ni identiques, ni à une lettre près, ni des anagrammes (les titres comme « Reine » ou « Comte » sont ignorés).
4. Faire un **contrôle anti-ressemblance** : la combinaison coiffure + couleur + accessoire signature + tenue ne doit rappeler aucun personnage connu.

## Dans le jeu

Le casting est branché. Après toute modification, dans cet ordre :

```bash
node tools/originals/check.mjs
node tools/originals/build.mjs    # planche de relecture
node tools/originals/export.mjs   # originals.json et portraits WebP du serveur (Playwright requis)
```

- Le serveur l'utilise dès qu'un joueur de la salle est sur l'app mobile, ou partout avec `CHARACTER_CAST=originals` (`artifacts/api-server/src/lib/engine/casts.ts`).
- Les portraits sont servis en WebP sous `/api/portraits/<id>.webp`.
- Un test compare `originals.json` à ce dossier : il échoue si l'export a été oublié.
- Une nouvelle valeur de trait doit être traduite dans `fr.ts` / `questions.ts` (web) et `trait_labels.dart` (mobile).

## Limites connues du style

- Il s'agit d'un style « vectoriel simplifié » : aplats, contours et un seul niveau d'ombrage. Le rendu est propre et cohérent, mais il n'atteint pas la qualité d'un illustrateur, qui reste prévue au §6.3.
- Il y a 5 poses (de face, tête inclinée à gauche ou à droite, trois-quarts gauche ou droite), mais le trois-quarts reste une approximation : seuls les traits du visage se décalent, la coiffure et la silhouette restent de face.
- Les coiffures sont des gabarits paramétrés. Les coupes courtes et plaquées ont maintenant du volume (touffes, pointes arrière, mèches rebelles), mais les coiffures bouclées très volumineuses (`curly` en blanc) peuvent rappeler un bonnet.
- Le dessin ne sait pas représenter les mains, les corps entiers, les poses dynamiques ou les vêtements complexes.
- Le trait « peuple marin » se lit grâce aux nageoires en éventail et aux écailles des joues ; à très petite taille, il peut se confondre avec les extraterrestres à nageoires anguleuses.
