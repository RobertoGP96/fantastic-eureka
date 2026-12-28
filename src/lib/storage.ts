// Almacén privado de los archivos de los comprobantes: un bucket compatible
// con S3 (Neon Object Storage). La BD guarda solo la clave; el archivo pasa
// SIEMPRE por el servidor (subida en la action, lectura en
// /api/comprobantes/[id]), así que el navegador nunca ve credenciales ni
// enlaces del almacén.
//
// Variables propias (`STORAGE_*`) y no las `AWS_*` habituales: Vercel reserva
// varias de esas. Sin configurar, la app funciona igual pero los comprobantes
// solo admiten referencia. Sin "server-only": lo usa también
// prisma/reset-data.ts.

import { AwsClient } from "aws4fetch";

export interface FileStorage {
  put(key: string, bytes: Uint8Array<ArrayBuffer>, type: string): Promise<void>;
  /** null si el archivo ya no está. */
  get(key: string): Promise<ReadableStream<Uint8Array> | null>;
  remove(key: string): Promise<void>;
}

type Env = Record<string, string | undefined>;

/** El almacén configurado por entorno, o null si falta algún dato. */
export function fileStorage(env: Env = process.env): FileStorage | null {
  const {
    STORAGE_ENDPOINT: endpoint,
    STORAGE_ACCESS_KEY_ID: accessKeyId,
    STORAGE_SECRET_ACCESS_KEY: secretAccessKey,
  } = env;
  if (!endpoint || !accessKeyId || !secretAccessKey) return null;

  const client = new AwsClient({
    accessKeyId,
    secretAccessKey,
    service: "s3",
    region: env.STORAGE_REGION || "us-east-2",
    retries: 2,
  });
  const base = `${endpoint.replace(/\/+$/, "")}/${env.STORAGE_BUCKET || "comprobantes"}`;

  const send = async (method: string, key: string, init: RequestInit = {}) => {
    const response = await client.fetch(`${base}/${key}`, {
      ...init,
      method,
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok || (response.status === 404 && method !== "PUT")) {
      return response;
    }
    // Solo el código: el cuerpo del error puede llevar datos de la petición.
    throw new Error(`Almacén de archivos: ${method} respondió ${response.status}`);
  };

  return {
    put: async (key, bytes, type) => {
      await send("PUT", key, { body: bytes, headers: { "Content-Type": type } });
    },
    get: async (key) => {
      const response = await send("GET", key);
      return response.status === 404 ? null : response.body;
    },
    remove: async (key) => {
      await send("DELETE", key);
    },
  };
}
