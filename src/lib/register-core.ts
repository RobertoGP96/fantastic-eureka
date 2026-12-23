// Lógica pura del alta de movimientos, compartida por la página /registrar
// (servidor) y por el panel que se abre desde los accesos (cliente).

export const REGISTER_MODES = ["gasto", "ingreso", "transferencia"] as const;
export type RegisterMode = (typeof REGISTER_MODES)[number];

/**
 * Tipo con el que nace el formulario. Un valor desconocido cae a gasto, y
 * también «transferencia» con menos de dos cuentas (no hay adónde transferir:
 * el formulario deshabilita esa opción).
 */
export function resolveRegisterMode(
  requested: string | undefined,
  accountCount: number
): RegisterMode {
  const mode = REGISTER_MODES.find((option) => option === requested) ?? "gasto";
  return mode === "transferencia" && accountCount < 2 ? "gasto" : mode;
}

/** Enlace a la página /registrar con el tipo y la cuenta preseleccionados. */
export function registerHref({
  mode,
  accountId,
}: { mode?: RegisterMode; accountId?: string } = {}): string {
  const search = new URLSearchParams();
  if (mode) search.set("tipo", mode);
  if (accountId) search.set("cuenta", accountId);
  const query = search.toString();
  return query ? `/registrar?${query}` : "/registrar";
}
