import java.net.URI
import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// Clé d'envoi du Play Store, décrite dans android/key.properties (jamais
// versionné, voir mobile/README.md « Signature Android »). Absente : clé de
// debug, pour installer une version release sur son téléphone, pas pour le store.
val keystore = Properties().apply {
    val file = rootProject.file("key.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}
val hasReleaseKey = keystore.getProperty("storeFile") != null

// Domaine des liens d'invitation, tiré du même --dart-define=WEB_URL que l'app.
// Flutter transmet les dart-define en base64, séparés par des virgules.
val webHost: String? = (project.findProperty("dart-defines") as String?)
    ?.split(",")
    ?.map { String(Base64.getDecoder().decode(it), Charsets.UTF_8) }
    ?.firstOrNull { it.startsWith("WEB_URL=") }
    ?.let { URI(it.removePrefix("WEB_URL=").trim()).host }

android {
    namespace = "com.animewho.app"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // Définitif dès la première publication (voir aussi ANDROID_STORE_URL dans lib/config).
        applicationId = "com.animewho.app"
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        versionCode = flutter.versionCode
        versionName = flutter.versionName
        // « .invalid » n'existe jamais : sans WEB_URL, aucun lien https n'ouvre l'app.
        manifestPlaceholders["inviteHost"] = webHost ?: "animewho.invalid"
    }

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = rootProject.file(keystore.getProperty("storeFile"))
                storePassword = keystore.getProperty("storePassword")
                keyAlias = keystore.getProperty("keyAlias")
                keyPassword = keystore.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            // Réduction du code (R8) : déjà activée par le plugin Flutter, avec
            // les règles fournies par chaque SDK. Rien à ajouter ici.
            signingConfig = signingConfigs.getByName(if (hasReleaseKey) "release" else "debug")
        }
    }
}

// Un .aab ne sert qu'au store : le refuser plutôt que le signer en debug.
gradle.taskGraph.whenReady {
    if (!hasReleaseKey && allTasks.any { it.name == "bundleRelease" }) {
        throw GradleException("android/key.properties manquant : un .aab pour le store doit être signé avec la clé d'envoi.")
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
