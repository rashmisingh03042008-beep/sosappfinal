/// <reference types="vite/client" />

interface ImportMetaEnv {
  VITE_MOCK_MODE: string;
  VITE_API_URL: string;
  VITE_AWS_REGION?: string;
  VITE_COGNITO_USER_POOL_ID?: string;
  VITE_COGNITO_CLIENT_ID?: string;
  [key: string]: string | boolean | undefined;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

