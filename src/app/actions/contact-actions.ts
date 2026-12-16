"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED } from "@/lib/services/context";
import * as contactService from "@/lib/services/contact-service";

// La lógica vive en src/lib/services/contact-service.ts (la comparte la API
// móvil); aquí solo sesión por cookie + revalidación de la UI web.

// El nombre del contacto se pinta en Inicio (vencimientos y campana), en las
// listas de deudas y mensualidades, en sus detalles y en los selectores de
// los dos formularios de alta.
function revalidateContactPaths(
  contactId: string,
  debtIds: string[] = [],
  planIds: string[] = []
) {
  revalidatePath("/");
  revalidatePath("/contactos");
  revalidatePath(`/contactos/${contactId}`);
  revalidatePath("/deudas");
  revalidatePath("/mensualidades");
  revalidatePath("/deudas/nueva");
  revalidatePath("/mensualidades/nueva");
  for (const id of debtIds) revalidatePath(`/deudas/${id}`);
  for (const id of planIds) revalidatePath(`/mensualidades/${id}`);
}

export async function createContact(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await contactService.createContact(
    { db: prisma, userId: user.id },
    input
  );
  if (result.success) revalidateContactPaths(result.data.id);
  return result;
}

export async function updateContact(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await contactService.updateContact(
    { db: prisma, userId: user.id },
    input
  );
  if (!result.success) return result;

  const { id, debtIds, planIds } = result.data;
  revalidateContactPaths(id, debtIds, planIds);
  return { success: true, data: { id } };
}

// Elimina el contacto (bloqueado si tiene deudas; sus mensualidades quedan
// sin contacto). El UI confirma antes. Detalle en contactService.deleteContact.
export async function deleteContact(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await contactService.deleteContact(
    { db: prisma, userId: user.id },
    input
  );
  if (!result.success) return result;

  const { id, planIds } = result.data;
  revalidateContactPaths(id, [], planIds);
  return { success: true, data: { id } };
}

// Fusiona el contacto `sourceId` dentro de `targetId`; `data.id` es el
// destino. Detalle en contactService.mergeContacts.
export async function mergeContacts(
  input: unknown
): Promise<ActionResult<{ id: string }>> {
  const user = await getSessionUser();
  if (!user) return { success: false, error: SESSION_EXPIRED };

  const result = await contactService.mergeContacts(
    { db: prisma, userId: user.id },
    input
  );
  if (!result.success) return result;

  const { id, debtIds, planIds } = result.data;
  revalidateContactPaths(id, debtIds, planIds);
  return { success: true, data: { id } };
}
