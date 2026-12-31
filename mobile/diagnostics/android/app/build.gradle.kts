plugins {
    id("com.android.application")
}

// Written by scripts/build-android.sh.
val generated = rootDir.resolve("../generated")

android {
    namespace = "org.huber.diagnostics"
    compileSdk = 37
    ndkVersion = "29.0.14206865"

    defaultConfig {
        applicationId = "org.huber.diagnostics"
        minSdk = 26
        targetSdk = 37
        versionCode = 1
        versionName = "0.1.0"
        // JNA also ships x86 and MIPS. Without this list such a device would load JNA but not Huber.
        ndk.abiFilters += listOf("arm64-v8a", "armeabi-v7a", "x86_64")
    }
    buildFeatures.buildConfig = true
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            // The local debug key makes a release build installable for measurement.
            // It is not a distribution key. This app must not be published.
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    sourceSets.getByName("main") {
        kotlin.directories.add(generated.resolve("kotlin").path)
        jniLibs.directories.add(generated.resolve("jniLibs").path)
        assets.directories.add(rootDir.resolve("../fixtures").path)
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    // Uncompressed, page-aligned libraries load straight from the APK.
    packaging.jniLibs.useLegacyPackaging = false
}

dependencies {
    // Apache-2.0 or LGPL-2.1-or-later. UniFFI's Kotlin bindings call the library through it.
    implementation("net.java.dev.jna:jna:5.19.1@aar")
    // Desktop unit test only.
    testImplementation("net.java.dev.jna:jna:5.19.1")
    testImplementation("org.json:json:20261213")
    testImplementation("junit:junit:4.13.2")
}

tasks.withType<Test>().configureEach {
    systemProperty("jna.library.path", rootDir.resolve("../target/debug").path)
    systemProperty("fixtures", rootDir.resolve("../fixtures").path)
}
