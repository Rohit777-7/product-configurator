/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_PRICING_API_URL?: string;
  readonly VITE_CONFIGURATION_API_URL?: string;
  readonly VITE_SHOPIFY_CART_ROOT?: string;
  readonly VITE_EMBED_PARENT_ORIGIN?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
