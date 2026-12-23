import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import { setSystemColors } from './theme';

const native = Platform.OS === 'android' ? requireOptionalNativeModule<{ read(): string[] | null }>('SystemPalette') : null;

export function refreshSystemPalette() {
  try {
    return setSystemColors(native?.read());
  } catch {
    return false;
  }
}
