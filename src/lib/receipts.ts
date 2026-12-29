import "server-only";

import { prisma } from "@/lib/db";
import { fileStorage } from "@/lib/storage";
import { toReceiptOption, type ReceiptOption } from "@/lib/receipts-core";

/** Lo que pinta una fila de comprobante. */
export const RECEIPT_OPTION_SELECT = {
  id: true,
  reference: true,
  fileName: true,
  fileType: true,
  issuedAt: true,
} as const;

export interface ReceiptFormOptions {
  /** false = sin almacén configurado: solo se admite la referencia. */
  filesEnabled: boolean;
  /** Los más recientes, para vincular uno ya guardado. */
  saved: ReceiptOption[];
}

/** Opciones de los drawers que adjuntan un comprobante. */
export async function loadReceiptFormOptions(
  userId: string
): Promise<ReceiptFormOptions> {
  const receipts = await prisma.receipt.findMany({
    where: { userId },
    select: RECEIPT_OPTION_SELECT,
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  return {
    filesEnabled: fileStorage() !== null,
    saved: receipts.map(toReceiptOption),
  };
}
