import { requireOptionalNativeModule } from 'expo-modules-core'
import type { LockinSshNativeModule } from './types'

export * from './types'

const nativeModule = requireOptionalNativeModule<LockinSshNativeModule>('LockinSsh')

export default nativeModule
