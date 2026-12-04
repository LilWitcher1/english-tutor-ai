import 'dotenv/config';
import type { ConfigContext, ExpoConfig } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => {
  const omitEmbeddedKeys = process.env.CLEAN_BUILD_NO_KEYS === '1';

  return {
    ...config,
    name: 'English Tutor AI',
    slug: 'english-tutor-ai',
    owner: 'lilwitcher',
    version: '1.0.0',
    orientation: 'portrait',
    platforms: ['android'],
    scheme: 'englishtutor',
    icon: './assets/icon.png',
    userInterfaceStyle: 'dark',
    android: {
      package: 'com.personal.englishtutor',
      permissions: ['android.permission.RECORD_AUDIO'],
      predictiveBackGestureEnabled: false,
      adaptiveIcon: {
        foregroundImage: './assets/android-icon-foreground.png',
        backgroundImage: './assets/android-icon-background.png',
        monochromeImage: './assets/android-icon-monochrome.png',
        backgroundColor: '#0E0F13',
      },
    },
    plugins: [
      'expo-router',
      'expo-sqlite',
      'expo-status-bar',
      'expo-secure-store',
      [
        'expo-audio',
        {
          microphonePermission:
            'Permite grabar tu voz para practicar pronunciación e inglés con el tutor.',
          recordAudioAndroid: true,
          enableBackgroundPlayback: false,
          enableBackgroundRecording: false,
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      ...config.extra,
      eas: {
        projectId: 'ca370c37-cb93-46c4-a2c9-7fcbe8d1fda1',
      },
      geminiApiKeyFree: omitEmbeddedKeys
        ? ''
        : (process.env.GEMINI_API_KEY_FREE ??
          process.env.EXPO_PUBLIC_GEMINI_API_KEY_FREE ??
          ''),
      geminiApiKeyPaid: omitEmbeddedKeys
        ? ''
        : (process.env.GEMINI_API_KEY_PAID ??
          process.env.EXPO_PUBLIC_GEMINI_API_KEY_PAID ??
          ''),
      geminiDefaultModel:
        process.env.GEMINI_DEFAULT_MODEL ?? 'gemini-3.8-flash',
    },
  };
};
