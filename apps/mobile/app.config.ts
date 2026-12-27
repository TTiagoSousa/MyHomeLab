import { execFileSync } from 'node:child_process';
import type { ExpoConfig } from 'expo/config';

const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

const versionFromGit = () => {
  try {
    return execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v*'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .trim()
      .replace(/^v/, '');
  } catch {
    return '';
  }
};

const candidate = (process.env.APP_VERSION ?? '').replace(/^v/, '') || versionFromGit();
const version = VERSION.test(candidate) ? candidate : '0.0.0';
const [major, minor, patch] = version.split('.').map(Number);
const versionCode = Math.max(1, major * 1_000_000 + Math.min(minor, 999) * 1000 + Math.min(patch, 999));

const abis = (process.env.ABIS ?? 'arm64-v8a,armeabi-v7a')
  .split(',')
  .map((abi) => abi.trim())
  .filter(Boolean);

const config: ExpoConfig = {
  name: 'MyHomeLab',
  slug: 'myhomelab',
  version,
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#060B12',
  android: {
    package: 'io.github.ttiagosousa.myhomelab',
    versionCode,
    allowBackup: false,
    adaptiveIcon: {
      backgroundColor: '#060B12',
      foregroundImage: './assets/android-icon-foreground.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    permissions: ['android.permission.VIBRATE', 'android.permission.POST_NOTIFICATIONS'],
    blockedPermissions: [
      'android.permission.USE_EXACT_ALARM',
      'android.permission.SCHEDULE_EXACT_ALARM',
      'android.permission.RECORD_AUDIO',
      'android.permission.READ_EXTERNAL_STORAGE',
      'android.permission.WRITE_EXTERNAL_STORAGE',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
    predictiveBackGestureEnabled: false,
  },
  plugins: [
    'expo-localization',
    ['expo-splash-screen', { image: './assets/splash-icon.png', imageWidth: 160, backgroundColor: '#060B12' }],
    ['./plugins/withAndroidBuild', { abis }],
    './plugins/withReleaseSigning',
    ['expo-notifications', { icon: './assets/android-icon-monochrome.png', color: '#6B93FF' }],
    'expo-background-task',
    [
      'react-native-android-widget',
      {
        widgets: [
          {
            name: 'Shortcuts',
            label: 'MyHomeLab',
            description: 'Atalhos e o Jarvis',
            minWidth: '250dp',
            minHeight: '110dp',
            targetCellWidth: 4,
            targetCellHeight: 2,
            resizeMode: 'horizontal|vertical',
            updatePeriodMillis: 1_800_000,
          },
        ],
      },
    ],
  ],
};

export default config;
