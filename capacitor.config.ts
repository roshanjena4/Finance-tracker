import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.personalfinance.manager',
  appName: 'Finance',
  webDir: 'dist',
  android: {
    // Never allow cleartext traffic: the app makes no network requests for financial data.
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    // Edge-to-edge: the web layer pads itself with env(safe-area-inset-*) (viewport-fit=cover).
    SystemBars: { insetsHandling: 'native', initialViewportFitValueHint: 'cover' },
    // SQLCipher on Android. The key is set by the app (SecurityService), never the plugin default.
    CapacitorSQLite: {
      androidIsEncryption: true,
      androidBiometric: { biometricAuth: false },
    },
  },
};

export default config;
