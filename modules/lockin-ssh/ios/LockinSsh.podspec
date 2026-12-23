Pod::Spec.new do |s|
  s.name           = 'LockinSsh'
  s.version        = '1.0.0'
  s.summary        = 'SSH, SFTP, shells and tunnels for Lock in'
  s.description    = 'Expo module over a small C core that wraps libssh2 (vendored) and OpenSSL.'
  s.author         = 'Lock in'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = { :type => 'BSD-3-Clause', :file => 'vendor/libssh2/COPYING' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.4'

  s.dependency 'ExpoModulesCore'
  s.dependency 'OpenSSL-Universal', '~> 3.3'

  s.source_files = '*.swift', 'core/*.{h,c}', 'vendor/libssh2/include/*.h', 'vendor/libssh2/src/*.{h,c}'
  # These two are #included by other files and must not be compiled on their own.
  s.exclude_files = 'vendor/libssh2/src/openssl.c', 'vendor/libssh2/src/blowfish.c'
  s.preserve_paths = 'vendor/**/*'
  s.public_header_files = 'core/lockin_ssh_core.h'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'GCC_PREPROCESSOR_DEFINITIONS' => '$(inherited) HAVE_CONFIG_H=1',
    'HEADER_SEARCH_PATHS' => '$(inherited) "$(PODS_TARGET_SRCROOT)/vendor/libssh2/include" "$(PODS_TARGET_SRCROOT)/vendor/libssh2/src"',
    'GCC_WARN_INHIBIT_ALL_WARNINGS' => 'YES'
  }
end
