import { fitWithin, isReceiptFileType } from "@/lib/receipt-file";

/** Lado mayor de la foto guardada: un recibo se lee bien y pesa ~300 KB. */
const MAX_SIDE = 1800;

/**
 * Reduce una foto en el navegador antes de subirla (también convierte a JPEG
 * las HEIC del iPhone, donde el navegador las sabe leer). Un PDF pasa tal
 * cual. Lanza si es una imagen que ni se puede leer ni se admite.
 */
export async function compressImage(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  try {
    // El navegador ya aplica la rotación EXIF al decodificar.
    const bitmap = await createImageBitmap(file);
    const size = fitWithin(bitmap.width, bitmap.height, MAX_SIDE);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Sin canvas");
    // Fondo blanco: una captura PNG transparente saldría negra en JPEG.
    context.fillStyle = "white";
    context.fillRect(0, 0, size.width, size.height);
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8)
    );
    if (!blob) throw new Error("No se pudo convertir");
    if (blob.size >= file.size && isReceiptFileType(file.type)) return file;
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", {
      type: "image/jpeg",
    });
  } catch (error) {
    if (isReceiptFileType(file.type)) return file;
    throw error;
  }
}
