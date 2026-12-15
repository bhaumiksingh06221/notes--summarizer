import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cognistudy.ai',
  appName: 'CogniStudy AI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'capacitor',
    cleartext: true,
  },
  android: {
    backgroundColor: '#09090b',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#09090b',
    contentInset: 'always',
  },
};

export default config;
