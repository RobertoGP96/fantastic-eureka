"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { revalidateDebtFormHosts, revalidateReceiptHosts } from "@/lib/revalidate-paths";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED } from "@/lib/services/context";
import * as accountService from "@/lib/services/account-service";

// La lógica vive en src/lib/services/account-service.ts (la comparte la API
// móvil); aquí solo sesión por cookie + revalidación de la UI web.

export async function createAccount(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await accountService.createAccount(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/cuentas");
    // Las cuentas alimentan los formularios de deuda y mensualidad.
    revalidateDebtFormHosts();
  }
  return result;
}

export async function setAccountIcon(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await accountService.setAccountIcon(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/cuentas");
    revalidatePath(`/cuentas/${result.data.id}`);
    revalidatePath("/conteo");
  }
  return result;
}

export async function updateAccount(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await accountService.updateAccount(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/cuentas");
    revalidatePath(`/cuentas/${result.data.id}`);
    // Pasar a cuenta de control (o dejar de serlo) cambia sus totales.
    revalidatePath("/movimientos");
    revalidateDebtFormHosts();
  }
  return result;
}

// Borra la cuenta con todo su historial (ver deleteAccount en el servicio).
export async function deleteAccount(
  input: unknown
): Promise<ActionResult<undefined>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await accountService.deleteAccount(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/cuentas");
    revalidatePath("/conteo");
    revalidatePath("/movimientos");
    revalidateDebtFormHosts();
    // Borrar la cuenta borra sus abonos: el pendiente por contacto reaparece.
    revalidatePath("/contactos");
    revalidateReceiptHosts(); // sus movimientos se van con sus vínculos
  }
  return result;
}
