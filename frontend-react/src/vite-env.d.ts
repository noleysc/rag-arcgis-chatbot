/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE?: string;
  /** "true" shows the Home donation box (lib/config.ts). */
  readonly VITE_SHOW_DONATION_BOX?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
