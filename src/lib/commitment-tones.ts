// Mapa de tonos ÚNICO de los compromisos (deudas, mensualidades y sus
// gadgets). El color significa lo mismo en todas las vistas:
//   ok      → dinero que viene hacia mí (me deben / cobro)
//   brand   → dinero que pago yo (debo / pago)
//   danger  → cuota vencida
//   neutral → cerrada, finalizada o sin nada pendiente
// El ámbar NO codifica dirección: queda para avisos y contadores. Antes cada
// vista traía su ternario y «lo que pago» salía ámbar en /deudas y
// verde-azul en /mensualidades.
// Los tintes ok y brand se parecen a 36 px: donde se mezclan direcciones, la
// dirección va TAMBIÉN en texto («por cobrar», «Pago»…) o con su flecha.
// Sin Prisma ni React (solo las flechas de lucide) — se testea en
// commitment-tones.test.ts.

import { ArrowDownLeft, ArrowUpRight, type LucideIcon } from "lucide-react";

/** Subconjunto de los tonos de `EntityAvatar` (se le pasa tal cual). */
export type CommitmentTone = "ok" | "brand" | "danger" | "neutral";

/**
 * Clases de la tesela cuadrada con la flecha de dirección (para los avatares
 * de iniciales, `EntityAvatar tone=…`). Literales: el escáner de Tailwind no
 * ve cadenas compuestas.
 */
export const TILE_TONE: Record<CommitmentTone, string> = {
  ok: "bg-ok-bg text-ok",
  brand: "bg-chip text-brand-ink",
  danger: "bg-danger-bg text-danger",
  neutral: "bg-subtle text-ink-soft",
};

/** Solo la tinta de cada tono (iconos sueltos que hacen de leyenda). */
export const TONE_INK: Record<CommitmentTone, string> = {
  ok: "text-ok",
  brand: "text-brand-ink",
  danger: "text-danger",
  neutral: "text-ink-soft",
};

/** Tono de una deuda: cerrada → neutral; abierta → según quién debe. */
export function debtTone(
  direction: string,
  status: string = "OPEN"
): CommitmentTone {
  if (status !== "OPEN") return "neutral";
  return direction === "RECEIVABLE" ? "ok" : "brand";
}

/**
 * Tono de una mensualidad: finalizada → neutral; con cuota vencida → danger;
 * si no, según sea cobro o pago.
 */
export function planTone(
  kind: string,
  state: { active?: boolean; overdue?: boolean } = {}
): CommitmentTone {
  if (state.active === false) return "neutral";
  if (state.overdue) return "danger";
  return kind === "COLLECT" ? "ok" : "brand";
}

/** Flecha de una deuda: el dinero entra (me deben) o sale (debo). */
export function debtIcon(direction: string): LucideIcon {
  return direction === "RECEIVABLE" ? ArrowDownLeft : ArrowUpRight;
}

/** Flecha de una mensualidad: el dinero entra (cobro) o sale (pago). */
export function planIcon(kind: string): LucideIcon {
  return kind === "COLLECT" ? ArrowDownLeft : ArrowUpRight;
}
