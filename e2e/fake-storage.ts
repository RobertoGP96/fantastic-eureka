// Almacén S3 de mentira EN MEMORIA para los E2E: la suite prueba la subida y
// la lectura reales de la app sin tocar el bucket de Neon. Exige la firma
// (sin comprobarla) para que una petición sin credenciales falle como fallaría
// en el de verdad.
import { createServer } from "node:http";
import { STORAGE_PORT } from "./storage-env";

const objects = new Map<string, { body: Buffer; type: string }>();

createServer(async (request, response) => {
  const key = request.url ?? "/";
  // Lo consulta Playwright para saber que ya escucha.
  if (key === "/") return void response.end("ok");
  if (!request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 ")) {
    return void response.writeHead(403).end();
  }
  if (request.method === "PUT") {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    objects.set(key, {
      body: Buffer.concat(chunks),
      type: request.headers["content-type"] ?? "application/octet-stream",
    });
    return void response.writeHead(200).end();
  }
  if (request.method === "DELETE") {
    objects.delete(key);
    return void response.writeHead(204).end();
  }
  const object = objects.get(key);
  if (!object) return void response.writeHead(404).end();
  response.writeHead(200, { "Content-Type": object.type }).end(object.body);
}).listen(STORAGE_PORT, "127.0.0.1");
