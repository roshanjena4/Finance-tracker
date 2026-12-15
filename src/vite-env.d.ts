/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_VERSION?: string;
  /** "true" only in the GitHub Actions debug APK: shows technical error text on screen. */
  readonly VITE_SHOW_ERROR_DETAILS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
