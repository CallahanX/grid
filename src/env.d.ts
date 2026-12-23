/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  readonly VITE_GOOGLE_LOGIN?: string;
  readonly VITE_LEGAL_OWNER?: string;
  readonly VITE_LEGAL_EMAIL?: string;
}
