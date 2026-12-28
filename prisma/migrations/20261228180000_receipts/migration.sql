-- Comprobantes de pago (foto, PDF o referencia) y a qué respaldan. ADITIVA e
-- idempotente: solo crea dos tablas nuevas, no toca ninguna fila existente.
-- El archivo NO vive aquí: solo su clave en el almacén privado.
CREATE TABLE IF NOT EXISTS "Receipt" (
    "id" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "userId" TEXT NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fileKey" TEXT,
    "fileName" TEXT,
    "fileType" TEXT,
    "fileSize" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Receipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "ReceiptLink" (
    "id" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "receiptId" TEXT NOT NULL,
    "invoiceId" TEXT,
    "transactionId" TEXT,
    "invoicePaymentId" TEXT,

    CONSTRAINT "ReceiptLink_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ReceiptLink_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Receipt"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReceiptLink_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReceiptLink_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ReceiptLink_invoicePaymentId_fkey" FOREIGN KEY ("invoicePaymentId") REFERENCES "InvoicePayment"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "Receipt_fileKey_key" ON "Receipt"("fileKey");
CREATE INDEX IF NOT EXISTS "Receipt_userId_issuedAt_idx" ON "Receipt"("userId", "issuedAt");
CREATE INDEX IF NOT EXISTS "Receipt_userId_updatedAt_idx" ON "Receipt"("userId", "updatedAt");
CREATE INDEX IF NOT EXISTS "ReceiptLink_invoiceId_idx" ON "ReceiptLink"("invoiceId");
CREATE INDEX IF NOT EXISTS "ReceiptLink_transactionId_idx" ON "ReceiptLink"("transactionId");
CREATE INDEX IF NOT EXISTS "ReceiptLink_invoicePaymentId_idx" ON "ReceiptLink"("invoicePaymentId");
CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptLink_receiptId_invoiceId_key" ON "ReceiptLink"("receiptId", "invoiceId");
CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptLink_receiptId_transactionId_key" ON "ReceiptLink"("receiptId", "transactionId");
CREATE UNIQUE INDEX IF NOT EXISTS "ReceiptLink_receiptId_invoicePaymentId_key" ON "ReceiptLink"("receiptId", "invoicePaymentId");
