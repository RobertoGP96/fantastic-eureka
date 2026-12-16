import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowRightLeft,
  SlidersHorizontal,
} from "lucide-react";
import { fmtDate, fmtSignedMinor, type DisplayCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface TxRow {
  id: string;
  kind: string;
  title: string;
  subtitle: string;
  occurredAt: Date;
  /** Monto con signo desde la perspectiva de la vista actual. */
  amountMinor: number;
  currency: DisplayCurrency;
}

const KIND_ICONS: Record<string, LucideIcon> = {
  INCOME: ArrowDownLeft,
  EXPENSE: ArrowUpRight,
  TRANSFER: ArrowRightLeft,
  ADJUSTMENT: SlidersHorizontal,
};

/** Icono del tipo de movimiento: el mismo en las listas y en el detalle. */
export function txKindIcon(kind: string): LucideIcon {
  return KIND_ICONS[kind] ?? ArrowRightLeft;
}

export type TxTone = "neutral" | "ok" | "danger";

/**
 * Tono de la tesela de un movimiento según su monto CON signo. Mover dinero
 * (transferencia, ajuste) no es ganarlo ni perderlo: tinte neutro.
 */
export function txTone(kind: string, amountMinor: number): TxTone {
  if (kind === "TRANSFER" || kind === "ADJUSTMENT") return "neutral";
  return amountMinor > 0 ? "ok" : "danger";
}

/** Clases de la tesela por tono (las comparten la lista y el detalle). */
export const TX_TONE_CLASS: Record<TxTone, string> = {
  neutral: "bg-subtle text-ink-soft",
  ok: "bg-ok-bg text-ok",
  danger: "bg-danger-bg text-danger",
};

const DAY_FMT = new Intl.DateTimeFormat("es", {
  day: "2-digit",
  month: "short",
});

/**
 * Fecha de una fila: «16 dic» si es del año en curso y «16 dic 2025» si no.
 * En un historial casi todo es de este año y repetirlo en cada fila solo
 * gastaba el ancho que en un móvil le hace falta al resto del subtítulo.
 */
export function txDateLabel(date: Date, now: Date = new Date()): string {
  return date.getFullYear() === now.getFullYear()
    ? DAY_FMT.format(date)
    : fmtDate(date);
}

/**
 * Historial de movimientos: UNA tarjeta con filas divididas (antes, una
 * tarjeta por movimiento). Cada fila es UN enlace a su detalle salvo en modo
 * `readOnly` (vista pública compartida: no hay sesión ni detalle que abrir).
 * `bare` quita el marco para incrustarla dentro de otra tarjeta (gadget de
 * cuenta de Inicio).
 *
 * Las filas se pintan en el orden recibido (del más reciente al más antiguo,
 * tal cual sale de la consulta): aquí NO se reordenan.
 *
 * La fecha abre el subtítulo y no se encoge: antes iba al FINAL de una línea
 * truncada y a 375 px era lo primero que se cortaba (con una nota larga
 * desaparecía entera). Lo que se trunca ahora es el resto (cuenta · nota).
 *
 * «Hoy» se resuelve al pintar para decidir si se omite el año: va en
 * componentes de SERVIDOR (zona horaria de la app).
 */
export function TxList({
  rows,
  readOnly = false,
  bare = false,
  className,
}: {
  rows: TxRow[];
  readOnly?: boolean;
  bare?: boolean;
  className?: string;
}) {
  if (rows.length === 0) return null;
  const now = new Date();
  return (
    <div
      className={cn(
        "divide-y divide-line-2",
        !bare && "overflow-hidden rounded-2xl border border-line bg-card",
        className
      )}
    >
      {rows.map((row) => {
        const Icon = txKindIcon(row.kind);
        const rowClass = cn(
          "flex items-center gap-3",
          bare ? "py-2.5" : "px-4 py-3",
          // Foco hacia dentro: la tarjeta recorta lo que sobresale. Sin marco
          // no hay esquinas de tarjeta que seguir y el anillo lleva las suyas.
          !readOnly &&
            "transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
          !readOnly && bare && "focus-visible:rounded-lg"
        );
        const content = (
          <>
            <span
              className={cn(
                "flex size-9 flex-none items-center justify-center rounded-xl",
                TX_TONE_CLASS[txTone(row.kind, row.amountMinor)]
              )}
            >
              <Icon className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-heading">
                {row.title}
              </div>
              <div className="flex min-w-0 text-xs text-muted">
                <time
                  dateTime={row.occurredAt.toISOString()}
                  className="flex-none"
                >
                  {txDateLabel(row.occurredAt, now)}
                </time>
                {row.subtitle && (
                  // El espacio inicial es de no separación: uno normal se
                  // perdería al principio del bloque y la fecha quedaría
                  // pegada al punto.
                  <span className="min-w-0 truncate">{` · ${row.subtitle}`}</span>
                )}
              </div>
            </div>
            <div
              className={cn(
                "money flex-none text-[15px] font-semibold whitespace-nowrap",
                row.amountMinor > 0 ? "text-ok" : "text-heading"
              )}
            >
              {fmtSignedMinor(row.amountMinor, row.currency)}
            </div>
          </>
        );
        return readOnly ? (
          <div key={row.id} className={rowClass}>
            {content}
          </div>
        ) : (
          <Link
            key={row.id}
            href={`/movimientos/${row.id}`}
            className={rowClass}
          >
            {content}
          </Link>
        );
      })}
    </div>
  );
}
