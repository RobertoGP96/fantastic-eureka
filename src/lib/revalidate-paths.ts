import "server-only";

import { revalidatePath } from "next/cache";

// Los formularios ya no tienen página propia (`/x/nueva`): viven en drawers
// de las listas y fichas, que cargan sus opciones (contactos, monedas,
// cuentas…) y se las pasan por props. Cuando una de esas opciones cambia hay
// que revalidar la página ANFITRIONA del drawer, no una ruta `/nueva`.

/**
 * Páginas que hospedan los formularios de factura. Llamar además al cambiar
 * una categoría o una tasa: son opciones suyas y de ningún otro compromiso.
 */
export function revalidateInvoiceFormHosts() {
  revalidatePath("/facturas");
  revalidatePath("/(app)/facturas/[id]", "page");
}

/** Listado y detalle de comprobantes: pintan aquello a lo que se vinculan. */
export function revalidateReceiptHosts() {
  revalidatePath("/comprobantes");
  revalidatePath("/(app)/comprobantes/[id]", "page");
}

/** Vistas que pintan un comprobante, tras cambiarlo o cambiar sus vínculos. */
export function revalidateReceiptPaths() {
  revalidateReceiptHosts();
  revalidatePath("/(app)/facturas/[id]", "page");
  revalidatePath("/(app)/movimientos/[id]", "page");
}

/**
 * Vistas que pintan una factura (o su pendiente) tras cambiarla o cambiar un
 * movimiento que la pagaba.
 */
export function revalidateInvoicePaths(invoiceIds: readonly string[]) {
  if (invoiceIds.length === 0) return;
  revalidatePath("/"); // «Próximos vencimientos» y la campana
  revalidatePath("/facturas");
  for (const id of invoiceIds) revalidatePath(`/facturas/${id}`);
  revalidateReceiptHosts(); // el detalle de un comprobante nombra la factura
  // Dar de alta una factura puede crear su contacto.
  revalidatePath("/contactos");
  revalidatePath("/(app)/contactos/[id]", "page");
}

/**
 * Páginas que hospedan los formularios de deuda, de mensualidad y de factura.
 * Llamar al crear, renombrar, archivar o borrar una cuenta o una moneda.
 */
export function revalidateDebtFormHosts() {
  revalidatePath("/deudas");
  revalidatePath("/mensualidades");
  revalidatePath("/(app)/contactos/[id]", "page");
  revalidateInvoiceFormHosts();
}
