import { ArrowDownLeft, ArrowUpRight, type LucideIcon } from "lucide-react";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

// Tesela de icono y avatar de iniciales de la familia «compromisos» (deudas,
// mensualidades, contactos y sus gadgets de Inicio). El color significa lo
// mismo en todas las vistas:
//   ok      → dinero que viene hacia mí (me deben / cobro)
//   accent  → dinero que pago yo (debo / pago)
//   danger  → vencido
//   neutral → cerrado, finalizado o sin nada pendiente
// El ámbar NO es color de dirección: queda para avisos y contadores. Antes
// cada vista traía su ternario y «lo que pago» salía ámbar en /deudas y
// verde-azul en /mensualidades.
// Sin "use client": lo usan páginas de servidor y componentes cliente.

export type TileTone = "accent" | "ok" | "danger" | "neutral";

type TileSize = "sm" | "md";

// Clases literales: el escáner de Tailwind no ve cadenas compuestas.
const TONE: Record<TileTone, string> = {
  accent: "bg-chip text-brand-ink",
  ok: "bg-ok-bg text-ok",
  danger: "bg-danger-bg text-danger",
  neutral: "bg-subtle text-ink-soft",
};

const SIZE: Record<TileSize, string> = {
  sm: "size-9",
  md: "size-10",
};

/** Tesela cuadrada con un icono (lucide ya lo marca aria-hidden). */
export function IconTile({
  icon: Icon,
  tone = "accent",
  size = "sm",
  className,
}: {
  icon: LucideIcon;
  tone?: TileTone;
  /** sm = 36 px (filas de lista); md = 40 px (tarjetas). */
  size?: TileSize;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex flex-none items-center justify-center rounded-xl",
        SIZE[size],
        TONE[tone],
        className
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/**
 * Círculo con las iniciales de una persona. aria-hidden: las iniciales
 * repiten un nombre que siempre va escrito al lado.
 */
export function InitialsAvatar({
  name,
  tone = "neutral",
  size = "sm",
  className,
}: {
  name: string;
  tone?: TileTone;
  size?: TileSize;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex flex-none items-center justify-center rounded-full text-xs font-semibold",
        SIZE[size],
        TONE[tone],
        className
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Tono de una deuda: cerrada → neutral; abierta → según quién debe. */
export function debtTone(direction: string, status: string = "OPEN"): TileTone {
  if (status !== "OPEN") return "neutral";
  return direction === "RECEIVABLE" ? "ok" : "accent";
}

/**
 * Tono de una mensualidad: finalizada → neutral; con cuota vencida → danger;
 * si no, según sea cobro o pago.
 */
export function planTone(
  kind: string,
  state: { active?: boolean; overdue?: boolean } = {}
): TileTone {
  if (state.active === false) return "neutral";
  if (state.overdue) return "danger";
  return kind === "COLLECT" ? "ok" : "accent";
}

/** Flecha de una deuda: el dinero entra (me deben) o sale (debo). */
export function debtIcon(direction: string): LucideIcon {
  return direction === "RECEIVABLE" ? ArrowDownLeft : ArrowUpRight;
}

/** Flecha de una mensualidad: el dinero entra (cobro) o sale (pago). */
export function planIcon(kind: string): LucideIcon {
  return kind === "COLLECT" ? ArrowDownLeft : ArrowUpRight;
}
