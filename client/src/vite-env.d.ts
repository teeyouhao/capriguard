/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TTS_URL?: string;
  readonly VITE_TTS_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
