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
    // 'css' also hands the insets to the page as --safe-area-inset-* variables (used as a fallback
    // where env() reports 0). On WebView < 140 Capacitor pads the window instead; the AppWindow
    // plugin paints that padding in the page colour, so there is no band under the status bar.
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'cover' },
    // SQLCipher on Android. The key is set by the app (SecurityService), never the plugin default.
    CapacitorSQLite: {
      androidIsEncryption: true,
      androidBiometric: { biometricAuth: false },
    },
  },
};

export default config;
