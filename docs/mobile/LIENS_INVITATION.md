# Liens d'invitation (partie privée)

L'écran « Partie privée » de l'app a un bouton **Inviter** : il partage le code et, si l'adresse du site est connue, un lien.

| Lien | Exemple | Qui l'ouvre |
|---|---|---|
| Site (format du client web) | `https://exemple.fr/?code=ABC234` | L'app si elle est installée **et** si le domaine est vérifié (ci-dessous), sinon le site, dans le navigateur |
| Schéma de l'app | `animewho://p/ABC234` | L'app seulement ; aucun fichier à héberger. Beaucoup de messageries ne le rendent pas cliquable |

Dans l'app, « Rejoindre avec un code » accepte aussi un lien ou le message entier collé dans le champ. Un lien reçu pendant une partie attend la fin de celle-ci.

> Une salle réunissant un joueur du site et un joueur de l'app utilise le casting original (`SERVER_CHANGES.md` §1.7).

## 1. Régler l'adresse du site

À chaque compilation, avec le même domaine que `SITE_URL` sur le serveur :

```bash
flutter build appbundle --dart-define=WEB_URL=https://exemple.fr …
```

- L'app s'en sert pour écrire le lien partagé. Sans `WEB_URL`, seul le code est partagé.
- **Android** : `android/app/build.gradle.kts` en tire le domaine du filtre `https` du manifeste (App Links). Rien d'autre à changer.
- **iOS** : voir §3, le domaine est aussi à écrire dans `ios/Flutter/Invite.xcconfig`.

Les deux fichiers ci-dessous doivent être servis **par ce domaine**, en HTTPS, sans redirection, avec `Content-Type: application/json`. Attention : beaucoup de serveurs de fichiers ignorent les dossiers commençant par un point, ou renvoient `index.html` à la place. Vérifier avec `curl -i`.

## 2. Android : `https://exemple.fr/.well-known/assetlinks.json`

```json
[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.animewho.app",
      "sha256_cert_fingerprints": ["AA:BB:…:FF"]
    }
  }
]
```

L'empreinte est celle de la clé de **signature de l'app** gérée par Google : Play Console › *Intégrité de l'app* › *Signature d'application Play* › SHA-256. Ce n'est pas celle de la clé d'envoi. Pour essayer un APK installé à la main, ajouter l'empreinte de sa clé (`keytool -list -v -keystore …`) à la liste.

Vérifier sur un appareil : `adb shell pm get-app-links com.animewho.app` doit afficher `verified`. Android ne sait pas filtrer sur `?code=` avant la version 15 : un lien vers la page d'accueil du site ouvre donc aussi l'app.

## 3. iOS : `https://exemple.fr/.well-known/apple-app-site-association`

Sans extension `.json`. `TEAMID` est l'identifiant d'équipe du compte développeur Apple.

```json
{
  "applinks": {
    "details": [
      {
        "appIDs": ["TEAMID.com.animewho.app"],
        "components": [{ "/": "/", "?": { "code": "??????" } }]
      }
    ]
  }
}
```

Puis, une seule fois :

1. Activer la capacité **Associated Domains** pour l'App ID `com.animewho.app` (developer.apple.com › Identifiers).
2. Dans `mobile/ios/Flutter/Invite.xcconfig`, retirer les `//` devant `INVITE_HOST` et `CODE_SIGN_ENTITLEMENTS` et mettre le domaine. Ces lignes sont désactivées par défaut : sans la capacité, la signature de l'app échouerait.

Apple lit le fichier par son propre cache : compter jusqu'à 24 h après une modification.

## 4. Ce qui n'est pas prouvé

La lecture des liens, le partage et l'arrivée dans la bonne salle sont testés avec de faux services. L'ouverture par le système (Android et iOS) ne l'est pas : à essayer sur de vrais téléphones, app fermée puis app ouverte.
