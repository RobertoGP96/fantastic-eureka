"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { revalidateInvoicePaths } from "@/lib/revalidate-paths";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED } from "@/lib/services/context";
import * as invoiceService from "@/lib/services/invoice-service";

// La lógica vive en src/lib/services/invoice-service.ts (la comparte la API
// móvil); aquí solo sesión por cookie + revalidación de la UI web.

export async function createInvoice(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await invoiceService.createInvoice(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) revalidateInvoicePaths([result.data.id]);
  return result;
}

export async function updateInvoice(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await invoiceService.updateInvoice(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidateInvoicePaths([result.data.id]);
    // El detalle de sus movimientos muestra el concepto.
    revalidatePath("/(app)/movimientos/[id]", "page");
  }
  return result;
}

export async function payInvoice(
  input: unknown
): Promise<ActionResult<{ id: string; settled: boolean }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await invoiceService.payInvoice(
    { db: prisma, userId: user.id },
    input
  );
  if (!result.success) return result;

  const { id, settled, invoiceId, accountId } = result.data;
  revalidateInvoicePaths([invoiceId]);
  revalidatePath("/cuentas");
  revalidatePath(`/cuentas/${accountId}`);
  revalidatePath("/movimientos");
  return { success: true, data: { id, settled } };
}

export async function setInvoiceCancelled(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await invoiceService.setInvoiceCancelled(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) revalidateInvoicePaths([result.data.id]);
  return result;
}

// Elimina la factura y el registro de sus pagos; los movimientos se conservan.
export async function deleteInvoice(
  input: unknown
): Promise<ActionResult<undefined>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await invoiceService.deleteInvoice(
    { db: prisma, userId: user.id },
    input
  );
  if (!result.success) return result;

  revalidateInvoicePaths([result.data.invoiceId]);
  revalidatePath("/movimientos");
  revalidatePath("/(app)/movimientos/[id]", "page");
  return { success: true, data: undefined };
}
