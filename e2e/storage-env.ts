export const STORAGE_PORT = 3012;

/** Variables del almacén para el dev server de los E2E. Credenciales falsas. */
export const TEST_STORAGE_ENV = {
  STORAGE_ENDPOINT: `http://127.0.0.1:${STORAGE_PORT}`,
  STORAGE_ACCESS_KEY_ID: "e2e",
  STORAGE_SECRET_ACCESS_KEY: "e2e",
  STORAGE_BUCKET: "comprobantes",
};
