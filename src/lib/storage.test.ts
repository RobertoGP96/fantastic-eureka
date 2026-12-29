// @vitest-environment node
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fileStorage, type FileStorage } from "./storage";

// Contra un servidor HTTP de verdad: lo que importa es qué sale por la red.
const seen: { method?: string; url?: string; auth?: string; body: string }[] = [];
let status = 200;
let server: Server;
let storage: FileStorage;

beforeAll(async () => {
  server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    seen.push({
      method: request.method,
      url: request.url,
      auth: request.headers.authorization,
      body,
    });
    response.writeHead(status).end("contenido");
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  storage = fileStorage({
    STORAGE_ENDPOINT: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    STORAGE_ACCESS_KEY_ID: "clave",
    STORAGE_SECRET_ACCESS_KEY: "secreto",
  })!;
});
afterAll(() => void server.close());

describe("fileStorage", () => {
  it("sin configurar no hay almacén", () => {
    expect(fileStorage({})).toBeNull();
    expect(fileStorage({ STORAGE_ENDPOINT: "https://x" })).toBeNull();
  });

  it("firma la petición y usa la ruta /bucket/clave", async () => {
    status = 200;
    await storage.put("u1/a.pdf", new Uint8Array([104, 105]), "application/pdf");
    expect(seen.at(-1)).toMatchObject({
      method: "PUT",
      url: "/comprobantes/u1/a.pdf",
      body: "hi",
    });
    expect(seen.at(-1)?.auth).toMatch(
      /^AWS4-HMAC-SHA256 Credential=clave\/\d{8}\/us-east-2\/s3\/aws4_request/
    );
    expect(await new Response(await storage.get("u1/a.pdf")).text()).toBe(
      "contenido"
    );
  });

  it("un archivo que falta es null al leer y no molesta al borrar", async () => {
    status = 404;
    expect(await storage.get("u1/no")).toBeNull();
    await expect(storage.remove("u1/no")).resolves.toBeUndefined();
  });

  it("un rechazo del almacén lanza, sin filtrar la respuesta", async () => {
    status = 403;
    await expect(
      storage.put("u1/a", new Uint8Array(1), "image/png")
    ).rejects.toThrow("Almacén de archivos: PUT respondió 403");
    status = 404;
    await expect(
      storage.put("u1/a", new Uint8Array(1), "image/png")
    ).rejects.toThrow("404");
  });
});
