"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { revalidateInvoiceFormHosts } from "@/lib/revalidate-paths";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED } from "@/lib/services/context";
import * as rateService from "@/lib/services/rate-service";

// La lógica vive en src/lib/services/rate-service.ts (la comparte la API
// móvil); aquí solo sesión por cookie + revalidación de la UI web.
export async function createExchangeRate(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await rateService.createExchangeRate(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) {
    revalidatePath("/");
    revalidatePath("/tasas");
    // El detalle de cada par muestra su histórico y hospeda este mismo
    // formulario en un drawer.
    revalidatePath("/(app)/tasas/[from]/[to]", "page");
    revalidatePath("/cuentas");
    revalidatePath("/movimientos");
    revalidateInvoiceFormHosts();
  }
  return result;
}
