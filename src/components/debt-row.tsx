import Link from "next/link";
import { DueBadge } from "@/components/due-badge";
import {
  IconTile,
  InitialsAvatar,
  debtIcon,
  debtTone,
  type TileTone,
} from "@/components/icon-tile";
import { ProgressBar } from "@/components/progress-bar";
import { Badge } from "@/components/ui/badge";
import { ListRow } from "@/components/ui/list";
import { abonadoLabel } from "@/lib/debts-core";
import {
  DEBT_DIRECTION_LABELS,
  DEBT_STATUS_LABELS,
  type DebtDirection,
  type DebtStatus,
} from "@/lib/domain";
import { fmtMinor, type DisplayCurrency } from "@/lib/format";

// Filas de deuda de /deudas, del detalle de un contacto y de los gadgets de
// Inicio. Van dentro de UNA tarjeta con `divide-y` (la pone quien las lista).
// Sin "use client": son de servidor (DueBadge resuelve «hoy» al pintar).

export interface DebtRowData {
  id: string;
  contactName: string;
  description: string;
  direction: string;
  status: string;
  currency: DisplayCurrency;
  totalMinor: number;
  paidMinor: number;
  remainingMinor: number;
  pct: number;
  nextDueAt: Date | null;
}

/**
 * Qué va de título: el contacto (listas generales) o la descripción (detalle
 * de un contacto, donde el nombre ya es el título de la página).
 */
type DebtRowPrimary = "contact" | "description";

// Mismo realce y anillo que <ListRow>: hacia dentro (la tarjeta que envuelve
// las filas recorta lo que sobresale) y redondeado solo con foco. La fila
// abierta no puede ser un ListRow porque su enlace es una rejilla, no un flex.
const ROW_STATE =
  "transition-colors hover:bg-subtle/60 focus-visible:rounded-2xl focus-visible:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

/** Tesela + título + subtítulo, comunes a la fila abierta y a la cerrada. */
function DebtIdentity({
  row,
  primary,
  tone,
  withDirection = false,
}: {
  row: DebtRowData;
  primary: DebtRowPrimary;
  tone: TileTone;
  /**
   * Antepone la dirección a la descripción. Lo usa la fila cerrada, que no
   * tiene el «por cobrar» / «por pagar» de la abierta ni color que la delate:
   * sin esto no se sabía si una deuda saldada era a favor o en contra.
   */
  withDirection?: boolean;
}) {
  const byContact = primary === "contact";
  const direction =
    DEBT_DIRECTION_LABELS[row.direction as DebtDirection] ?? row.direction;
  return (
    <>
      {byContact ? (
        <InitialsAvatar name={row.contactName} tone={tone} />
      ) : (
        // Con la descripción de título todas las filas son de la misma
        // persona: sus iniciales no distinguirían nada, la dirección sí.
        <IconTile icon={debtIcon(row.direction)} tone={tone} />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">
          {byContact ? row.contactName : row.description}
        </div>
        <div className="truncate text-xs text-muted">
          {byContact
            ? withDirection
              ? `${direction} · ${row.description}`
              : row.description
            : direction}
        </div>
      </div>
    </>
  );
}

/**
 * Fila de deuda ABIERTA: UN solo <Link> a /deudas/[id] con todo su texto
 * dentro (los tests E2E la localizan por el nombre del contacto: no añadir un
 * segundo enlace). Rejilla propia por fila: en móvil, quién + pendiente
 * arriba y el avance debajo; en escritorio, tres columnas. La del pendiente
 * tiene un mínimo holgado (9rem) para que las columnas coincidan de una fila
 * a otra.
 */
export function DebtRow({
  row,
  primary = "contact",
}: {
  row: DebtRowData;
  primary?: DebtRowPrimary;
}) {
  const receivable = row.direction === "RECEIVABLE";
  const hasPayments = row.paidMinor > 0;

  return (
    <Link
      href={`/deudas/${row.id}`}
      className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2.5 px-4 py-3 @4xl/main:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(9rem,auto)] @4xl/main:items-center @4xl/main:gap-x-5 ${ROW_STATE}`}
    >
      <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
        <DebtIdentity
          row={row}
          primary={primary}
          tone={debtTone(row.direction, row.status)}
        />
      </div>

      {(hasPayments || row.nextDueAt) && (
        <div className="col-span-2 row-start-2 flex min-w-0 flex-col items-start gap-2 pl-12 @4xl/main:col-span-1 @4xl/main:col-start-2 @4xl/main:row-start-1 @4xl/main:pl-0">
          {hasPayments && (
            <div className="w-full">
              {/* La frase entera en UN elemento: los tests la buscan tal cual. */}
              <div className="text-xs text-muted">
                {abonadoLabel(
                  fmtMinor(row.paidMinor, row.currency),
                  fmtMinor(row.totalMinor, row.currency),
                  row.pct
                )}
              </div>
              <ProgressBar percent={row.pct} className="mt-1.5" />
            </div>
          )}
          {row.nextDueAt && (
            // whitespace-normal: es la etiqueta más larga de la fila («… ·
            // Vencida hace 12 días») y en móviles de 320 px no cabe en una
            // línea.
            <DueBadge
              dueAt={row.nextDueAt}
              prefix="Próxima cuota"
              className="whitespace-normal"
            />
          )}
        </div>
      )}

      <div className="col-start-2 row-start-1 text-right @4xl/main:col-start-3">
        <div className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {fmtMinor(row.remainingMinor, row.currency)}
        </div>
        {/* En minúsculas en el DOM: los tests lo comprueban así. Con la
            descripción de título la dirección ya va en el subtítulo. */}
        <div className="text-xs text-muted">
          {primary === "description"
            ? "pendiente"
            : receivable
              ? "por cobrar"
              : "por pagar"}
        </div>
      </div>
    </Link>
  );
}

/**
 * Fila de deuda cerrada (Saldada / Cancelada) con su total y badge. Tono
 * neutro: cerrada ya no hay nada por cobrar ni pagar; la dirección queda
 * escrita en el subtítulo.
 */
export function DebtHistoryRow({
  row,
  primary = "contact",
}: {
  row: DebtRowData;
  primary?: DebtRowPrimary;
}) {
  return (
    <ListRow href={`/deudas/${row.id}`}>
      <DebtIdentity row={row} primary={primary} tone="neutral" withDirection />
      <div className="flex flex-none flex-col items-end gap-1">
        <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {fmtMinor(row.totalMinor, row.currency)}
        </span>
        <Badge variant={row.status === "PAID" ? "ok" : "neutral"}>
          {DEBT_STATUS_LABELS[row.status as DebtStatus] ?? row.status}
        </Badge>
      </div>
    </ListRow>
  );
}
