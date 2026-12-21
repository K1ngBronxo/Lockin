const { withAppBuildGradle } = require('expo/config-plugins')

/**
 * JSch and BouncyCastle both ship META-INF/versions/<n>/OSGI-INF/MANIFEST.MF,
 * which breaks mergeReleaseJavaResource. Exclude those metadata files.
 */
module.exports = function withPackagingExcludes(config) {
  return withAppBuildGradle(config, (cfg) => {
    const marker = '// lockin-packaging-excludes'
    if (!cfg.modResults.contents.includes(marker)) {
      cfg.modResults.contents += `
${marker}
android {
    packagingOptions {
        resources {
            excludes += ['META-INF/versions/*/OSGI-INF/MANIFEST.MF', 'META-INF/versions/**/OSGI-INF/MANIFEST.MF', 'META-INF/LICENSE*', 'META-INF/NOTICE*', 'META-INF/DEPENDENCIES']
        }
    }
}
`
    }
    return cfg
  })
}
