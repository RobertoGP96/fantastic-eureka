// Reglas del archivo de un comprobante. Lógica pura: la usan el formulario
// (avisa antes de subir) y el servicio (que es quien decide).

/** Vercel rechaza peticiones de más de 4,5 MB: se deja sitio al resto. */
export const MAX_FILE_BYTES = 4 * 1024 * 1024;
/** Tope por usuario: el almacén es compartido por toda la instancia. */
export const MAX_USER_BYTES = 300 * 1024 * 1024;

export const FILE_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
} as const;
export type ReceiptFileType = keyof typeof FILE_EXTENSIONS;

export const isReceiptFileType = (type: string): type is ReceiptFileType =>
  Object.hasOwn(FILE_EXTENSIONS, type);

/**
 * Tipo REAL del archivo por sus primeros bytes: el nombre y el tipo que
 * declara el navegador los elige quien lo sube. null = no admitido.
 */
export function sniffFileType(bytes: Uint8Array): ReceiptFileType | null {
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (bytes[0] === 0x89 && ascii(1, 8) === "PNG\r\n\x1a\n") return "image/png";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (ascii(0, 5) === "%PDF-") return "application/pdf";
  return null;
}

/**
 * Nombre que se guarda y se muestra: sin ruta ni caracteres de control, corto
 * y con la extensión del tipo real.
 */
export function cleanFileName(name: string, type: ReceiptFileType): string {
  const base = (name.split(/[\\/]/).pop() ?? "")
    .replace(/\.[^.]*$/, "")
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .trim()
    .slice(0, 80);
  return `${base || "comprobante"}.${FILE_EXTENSIONS[type]}`;
}

/** Medidas para que quepa en `max` × `max` sin deformar ni ampliar. */
export function fitWithin(
  width: number,
  height: number,
  max: number
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** «820 KB», «1,4 MB». */
export function fmtFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
