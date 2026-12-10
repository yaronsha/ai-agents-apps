// Standalone JVM build so the schema model can be tested without the Android app.
// The same source file is meant to be dropped into the app module later.
plugins {
    kotlin("jvm") version "2.0.21"
    kotlin("plugin.serialization") version "2.0.21"
}

repositories { mavenCentral() }

dependencies {
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    testImplementation(kotlin("test"))
}



tasks.test { useJUnitPlatform() }
