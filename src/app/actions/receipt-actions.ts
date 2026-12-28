"use server";

import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  revalidateInvoicePaths,
  revalidateReceiptPaths,
} from "@/lib/revalidate-paths";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED, type ServiceContext } from "@/lib/services/context";
import * as receiptService from "@/lib/services/receipt-service";
import { fileStorage } from "@/lib/storage";

// La lógica vive en src/lib/services/receipt-service.ts; aquí solo sesión por
// cookie + revalidación. Las dos que admiten archivo reciben un FormData:
// `data` (los campos en JSON) y `file` (opcional).

async function context(): Promise<ServiceContext | null> {
  const user = await getSessionUser();
  return user ? { db: prisma, userId: user.id } : null;
}

async function readUpload(form: FormData) {
  let input: unknown = null;
  try {
    input = JSON.parse(String(form.get("data")));
  } catch {
    // Queda en null: el esquema lo rechaza con su mensaje.
  }
  const file = form.get("file");
  return {
    input,
    options: {
      storage: fileStorage(),
      file:
        file instanceof File && file.size > 0
          ? { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
          : null,
    },
  };
}

export async function createReceipt(
  form: FormData
): Promise<ActionResult<{ id: string }>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const { input, options } = await readUpload(form);
  const result = await receiptService.createReceipt(ctx, input, options);
  if (result.success) revalidateReceiptPaths();
  return result;
}

export async function updateReceipt(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const result = await receiptService.updateReceipt(ctx, input);
  if (result.success) revalidateReceiptPaths();
  return result;
}

export async function linkReceipt(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const result = await receiptService.linkReceipt(ctx, input);
  if (result.success) revalidateReceiptPaths();
  return result;
}

export async function unlinkReceipt(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const result = await receiptService.unlinkReceipt(ctx, input);
  if (result.success) revalidateReceiptPaths();
  return result;
}

export async function deleteReceipt(
  input: unknown
): Promise<ActionResult<undefined>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const result = await receiptService.deleteReceipt(ctx, input, {
    storage: fileStorage(),
  });
  if (result.success) revalidateReceiptPaths();
  return result;
}

export async function payInvoiceWithReceipt(
  form: FormData
): Promise<ActionResult<{ id: string; settled: boolean }>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const { input, options } = await readUpload(form);
  const result = await receiptService.payInvoiceWithReceipt(ctx, input, options);
  if (!result.success) return result;

  const { id, settled, invoiceId } = result.data;
  revalidateInvoicePaths([invoiceId]);
  revalidateReceiptPaths();
  return { success: true, data: { id, settled } };
}

export async function removeReceiptPayment(
  input: unknown
): Promise<ActionResult<undefined>> {
  const ctx = await context();
  if (!ctx) return { success: false, error: SESSION_EXPIRED };
  const result = await receiptService.removeReceiptPayment(ctx, input);
  if (!result.success) return result;
  revalidateInvoicePaths([result.data.invoiceId]);
  revalidateReceiptPaths();
  return { success: true, data: undefined };
}
