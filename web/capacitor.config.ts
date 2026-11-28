import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kawach.sakshiprahari',
  appName: 'Kavach — Personal Safety',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#F6F3EE',
  },
};

export default config;
