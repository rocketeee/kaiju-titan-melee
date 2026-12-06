import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.kaijutitan.melee',
  appName: 'Kaiju Titan Melee',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#070b14',
    allowMixedContent: false,
    webContentsDebuggingEnabled: true,
  },
};

export default config;
