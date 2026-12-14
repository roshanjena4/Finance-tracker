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
  },
};

export default config;
