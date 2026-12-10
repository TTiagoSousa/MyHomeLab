import { Platform } from 'react-native';

export const monoFont = Platform.select({ android: 'monospace', ios: 'Menlo', default: 'monospace' });
