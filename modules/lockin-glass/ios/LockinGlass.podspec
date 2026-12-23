Pod::Spec.new do |s|
  s.name           = 'LockinGlass'
  s.version        = '1.0.0'
  s.summary        = 'Liquid Glass view for Lock in'
  s.description    = 'UIGlassEffect on iOS 26, a layered blur on older versions.'
  s.author         = 'Lock in'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true
  s.swift_version  = '5.4'
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end
