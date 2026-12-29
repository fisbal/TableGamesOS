plugins { id("com.android.application") }

fun prop(key: String, fallback: String): String = (project.findProperty(key) as String?) ?: fallback
val key = prop("mbStoreFile", "")

android {
    namespace = "com.martinb.tabletv"
    compileSdk = 34
    defaultConfig {
        applicationId = "com.martinb.tablegamestv"
        minSdk = 22 // Fire OS 5
        targetSdk = 34
        versionCode = prop("mbVersionCode", "1").toInt()
        versionName = "1." + prop("mbVersionCode", "0")
    }
    // the family key of the hub's apps: a new version installs over the last one
    signingConfigs {
        if (key.isNotEmpty()) create("family") {
            storeFile = file(key)
            storePassword = prop("mbStorePass", "martinb2026")
            keyAlias = prop("mbKeyAlias", "martinb")
            keyPassword = prop("mbStorePass", "martinb2026")
        }
    }
    buildTypes {
        getByName("release") { if (key.isNotEmpty()) signingConfig = signingConfigs.getByName("family") }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint { checkReleaseBuilds = false; abortOnError = false }
}
