/**
 * Config plugin: sign release builds with the real upload key.
 *
 * Expo's template signs `release` with the *debug* keystore and says so in a
 * comment. That produces an APK that installs but can never be updated by a
 * properly signed one, so it has to be replaced before shipping.
 *
 * This exists as a plugin rather than a hand edit because `android/` is generated
 * — every `expo prebuild` regenerates `build.gradle` and would silently revert a
 * manual change, quietly putting debug signing back into a release build.
 *
 * Credentials are read from Gradle properties, which live in
 * `~/.gradle/gradle.properties` — outside the repository, so no secret is ever
 * committed:
 *
 *   MUSIC_APP_UPLOAD_STORE_FILE      absolute path to the .jks
 *   MUSIC_APP_UPLOAD_KEY_ALIAS       key alias
 *   MUSIC_APP_UPLOAD_STORE_PASSWORD  keystore password
 *   MUSIC_APP_UPLOAD_KEY_PASSWORD    key password
 *
 * Note: keytool creates PKCS12 keystores by default, and PKCS12 does not support a
 * key password that differs from the store password — `-keypass` is ignored with a
 * warning. So the two password properties must hold the *same* value. Setting them
 * differently fails at packaging time with "Given final block not properly padded",
 * which does not obviously point at the cause.
 *
 * When those properties are absent the build deliberately keeps debug signing and
 * prints a loud warning, rather than failing — a contributor without the key can
 * still build and run the app.
 */

const { withAppBuildGradle } = require('expo/config-plugins');

/** Inserted into `signingConfigs { … }`. */
const RELEASE_SIGNING_CONFIG = `
        release {
            // Populated from ~/.gradle/gradle.properties; see plugins/withReleaseSigning.js
            if (project.hasProperty('MUSIC_APP_UPLOAD_STORE_FILE')) {
                storeFile file(MUSIC_APP_UPLOAD_STORE_FILE)
                storePassword MUSIC_APP_UPLOAD_STORE_PASSWORD
                keyAlias MUSIC_APP_UPLOAD_KEY_ALIAS
                keyPassword MUSIC_APP_UPLOAD_KEY_PASSWORD
            }
        }`;

/**
 * Chooses the signing config at *configuration* time, so a missing key downgrades
 * to debug signing with a warning instead of failing the build.
 */
const RELEASE_SIGNING_SELECTOR = `            signingConfig project.hasProperty('MUSIC_APP_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug
            if (!project.hasProperty('MUSIC_APP_UPLOAD_STORE_FILE')) {
                logger.warn('WARNING: MUSIC_APP_UPLOAD_STORE_FILE is not set — this release build is signed with the DEBUG key and must not be distributed.')
            }`;

/** The template's debug-signed release, which is what we're replacing. */
const TEMPLATE_RELEASE_SIGNING = `            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (gradleConfig) => {
    let contents = gradleConfig.modResults.contents;

    // Idempotent: prebuild can run repeatedly, and the plugin may already have run.
    if (contents.includes('MUSIC_APP_UPLOAD_STORE_FILE')) {
      return gradleConfig;
    }

    const signingConfigsAnchor = `    signingConfigs {`;
    if (!contents.includes(signingConfigsAnchor)) {
      throw new Error(
        'withReleaseSigning: could not find the signingConfigs block in app/build.gradle. ' +
          'The Expo template layout changed — update this plugin rather than editing the ' +
          'generated file, which prebuild will overwrite.',
      );
    }
    contents = contents.replace(
      signingConfigsAnchor,
      `${signingConfigsAnchor}${RELEASE_SIGNING_CONFIG}`,
    );

    if (!contents.includes(TEMPLATE_RELEASE_SIGNING)) {
      throw new Error(
        'withReleaseSigning: could not find the template\'s debug-signed release config. ' +
          'Refusing to continue, because silently leaving it in place would ship a ' +
          'release APK signed with the debug key.',
      );
    }
    contents = contents.replace(TEMPLATE_RELEASE_SIGNING, RELEASE_SIGNING_SELECTOR);

    gradleConfig.modResults.contents = contents;
    return gradleConfig;
  });
};
