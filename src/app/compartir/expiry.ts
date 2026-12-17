import { shareRemainingLabel } from "@/lib/account-share";
import { daysUntil } from "@/lib/dates";

// Caducidad del enlace tal como la lee quien lo recibe: cuánto le queda (en
// relativo) y a qué hora de SU reloj se corta. Lógica pura: la usa la tarjeta
// cliente de /compartir/[token], que es quien conoce la hora del navegador.

const TIME_FMT = new Intl.DateTimeFormat("es", {
  hour: "2-digit",
  minute: "2-digit",
});
const DAY_FMT = new Intl.DateTimeFormat("es", {
  day: "numeric",
  month: "short",
});

/** Hora absoluta de corte: «Hoy, 14:05», «Mañana, 09:30» o «18 dic, 09:30». */
export function expiryClockLabel(expiresAt: Date, now: Date): string {
  const time = TIME_FMT.format(expiresAt);
  const days = daysUntil(expiresAt, now);
  if (days === 0) return `Hoy, ${time}`;
  if (days === 1) return `Mañana, ${time}`;
  return `${DAY_FMT.format(expiresAt)}, ${time}`;
}

export interface ShareExpiryText {
  /** Rótulo de la tarjeta; con `value` se lee de corrido («Vence en 5 h»). */
  label: string;
  /** Tiempo restante («23 h 10 min», «45 min»…) o «Caducado». */
  value: string;
  /** Hora absoluta de corte; al caducar, qué hacer. */
  hint: string;
  expired: boolean;
}

/**
 * Textos de la tarjeta de vigencia. El código vive 24 h, pero la página puede
 * seguir abierta cuando se cumple: entonces lo dice en vez de quedarse en
 * «menos de 1 min».
 */
export function shareExpiryText(expiresAt: Date, now: Date): ShareExpiryText {
  if (expiresAt.getTime() <= now.getTime()) {
    return {
      label: "Enlace",
      value: "Caducado",
      hint: "Pide un código nuevo a quien te lo compartió.",
      expired: true,
    };
  }
  return {
    label: "Vence en",
    value: shareRemainingLabel(expiresAt, now),
    hint: expiryClockLabel(expiresAt, now),
    expired: false,
  };
}
