// Textos de un comprobante. Lógica pura (con tests).
import { fmtDate } from "@/lib/format";

interface ReceiptLabelData {
  reference: string | null;
  fileName: string | null;
  fileType: string | null;
  issuedAt: Date;
}

/** Opción de un selector o fila de una lista, ya con sus textos. */
export interface ReceiptOption {
  id: string;
  title: string;
  subtitle: string;
}

export function receiptTitle(
  receipt: Pick<ReceiptLabelData, "reference" | "fileName">
): string {
  return receipt.reference || receipt.fileName || "Comprobante";
}

/** «PDF», «Foto» o «Referencia» (sin archivo). */
export function receiptFileLabel(fileType: string | null): string {
  if (!fileType) return "Referencia";
  return fileType === "application/pdf" ? "PDF" : "Foto";
}

export function toReceiptOption(
  receipt: ReceiptLabelData & { id: string }
): ReceiptOption {
  return {
    id: receipt.id,
    title: receiptTitle(receipt),
    subtitle: `${fmtDate(receipt.issuedAt)} · ${receiptFileLabel(receipt.fileType)}`,
  };
}
