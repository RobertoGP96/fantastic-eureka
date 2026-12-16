import Link from "next/link";
import { DueBadge } from "@/components/due-badge";
import { IconTile, planIcon, planTone } from "@/components/icon-tile";
import { SettleInstallment } from "@/components/settle-installment";
import { Badge } from "@/components/ui/badge";
import { ListRow } from "@/components/ui/list";
import {
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  type Frequency,
  type PlanKind,
} from "@/lib/domain";
import { fmtMinor, minorToInput, type DisplayCurrency } from "@/lib/format";

// Filas de mensualidad de /mensualidades, del detalle de un contacto y de los
// gadgets de Inicio. Van dentro de UNA tarjeta con `divide-y` (la pone quien
// las lista). Sin "use client": son de servidor (DueBadge resuelve «hoy» al
// pintar); el formulario de saldar sí es cliente.

export interface PlanRowData {
  id: string;
  description: string;
  kind: string;
  frequency: string;
  active: boolean;
  amountMinor: number;
  currency: DisplayCurrency & { code: string };
  contactName: string | null;
  paidCount: number;
  overdue: boolean;
  next: { id: string; dueAt: Date; amountMinor: number } | null;
  /** Monto propuesto para saldar `next` (ya recortado al pendiente de la deuda). */
  settleAmountMinor: number | null;
  settleAccountId: string | null;
}

/**
 * Qué va de subtítulo: el contacto (listas generales) o el tipo «Pago» /
 * «Cobro» (detalle de un contacto, donde el nombre ya es el título de la
 * página y repetirlo en cada fila no distingue nada).
 */
type PlanRowSecondary = "contact" | "kind";

// Mismo realce y anillo que <ListRow>: hacia dentro (la tarjeta que envuelve
// las filas recorta lo que sobresale) y redondeado solo con foco. La fila
// activa no puede ser un ListRow porque su enlace es una rejilla, no un flex.
const ROW_STATE =
  "transition-colors hover:bg-subtle/60 focus-visible:rounded-2xl focus-visible:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset";

function kindLabel(kind: string): string {
  return PLAN_KIND_LABELS[kind as PlanKind] ?? kind;
}

/** «1 saldada» / «3 saldadas»: una sola cadena, sin nada entre número y palabra. */
function paidLabel(count: number): string {
  return `${count} saldada${count === 1 ? "" : "s"}`;
}

/**
 * Fila de mensualidad ACTIVA: un <article> con UN solo <Link> a
 * /mensualidades/[id] (los tests E2E lo localizan así). Si `settle` viene, el
 * formulario de saldar va FUERA del enlace: debajo en móvil, a la derecha en
 * escritorio. `settleColumn` reserva esa columna aunque esta fila no salde,
 * para que los montos queden alineados entre filas con y sin formulario.
 */
export function PlanRow({
  row,
  settle,
  settleColumn = false,
  secondary = "contact",
}: {
  row: PlanRowData;
  /** Cuentas (de la moneda del plan) desde las que se puede saldar la cuota. */
  settle?: { accounts: { id: string; name: string }[] } | null;
  settleColumn?: boolean;
  secondary?: PlanRowSecondary;
}) {
  const { next } = row;

  return (
    <article
      className={
        settleColumn
          ? "@4xl/main:grid @4xl/main:grid-cols-[minmax(0,1fr)_20rem]"
          : undefined
      }
    >
      {/* Rejilla propia por fila: en móvil, qué + monto arriba y las
          etiquetas debajo; en escritorio, tres columnas. El mínimo de la del
          monto (7rem) mantiene las columnas alineadas de una fila a otra. */}
      <Link
        href={`/mensualidades/${row.id}`}
        className={`grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 @4xl/main:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(7rem,auto)] @4xl/main:items-center @4xl/main:gap-x-5 ${ROW_STATE}`}
      >
        <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
          <IconTile
            icon={planIcon(row.kind)}
            tone={planTone(row.kind, {
              active: row.active,
              overdue: row.overdue,
            })}
          />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-medium text-heading">
              {row.description}
            </div>
            <div className="truncate text-xs text-muted">
              {secondary === "kind"
                ? kindLabel(row.kind)
                : (row.contactName ?? "Sin contacto")}
            </div>
          </div>
        </div>

        <div className="col-span-2 row-start-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5 pl-12 @4xl/main:col-span-1 @4xl/main:col-start-2 @4xl/main:row-start-1 @4xl/main:pl-0">
          <Badge variant="neutral">
            {FREQUENCY_LABELS[row.frequency as Frequency] ?? row.frequency}
          </Badge>
          {next && <DueBadge dueAt={next.dueAt} />}
          {row.paidCount > 0 && (
            <span className="text-xs text-muted">
              {paidLabel(row.paidCount)}
            </span>
          )}
        </div>

        <div className="money col-start-2 row-start-1 text-right text-[15px] font-semibold whitespace-nowrap text-heading @4xl/main:col-start-3">
          {fmtMinor(row.amountMinor, row.currency)}
        </div>
      </Link>

      {settle && next && (
        <div className="bg-subtle/50 px-4 py-3 @4xl/main:flex @4xl/main:flex-col @4xl/main:justify-center @4xl/main:bg-transparent @4xl/main:pl-0">
          {/* key por cuota, cuenta y monto propuesto: al saldar llega la cuota
              siguiente y el formulario debe re-inicializarse (si no, heredaba
              el monto editado de la anterior); también si un abono a la deuda
              baja lo que queda por saldar. */}
          <SettleInstallment
            key={`${next.id}-${row.settleAccountId ?? "none"}-${row.settleAmountMinor ?? next.amountMinor}`}
            installmentId={next.id}
            accounts={settle.accounts}
            defaultAmount={minorToInput(
              row.settleAmountMinor ?? next.amountMinor,
              row.currency.decimalPlaces
            )}
            currencyCode={row.currency.code}
            kind={row.kind}
            defaultAccountId={row.settleAccountId}
            label={row.description}
          />
        </div>
      )}
    </article>
  );
}

/**
 * Fila de mensualidad finalizada: tono neutro, monto de la cuota y badge. El
 * tipo va siempre en el subtítulo; el contacto, solo si no es ya el título de
 * la página (`secondary="kind"`).
 */
export function PlanHistoryRow({
  row,
  secondary = "contact",
}: {
  row: PlanRowData;
  secondary?: PlanRowSecondary;
}) {
  const contact =
    secondary === "contact" && row.contactName ? ` · ${row.contactName}` : "";

  return (
    <ListRow href={`/mensualidades/${row.id}`}>
      <IconTile icon={planIcon(row.kind)} tone="neutral" />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">
          {row.description}
        </div>
        <div className="truncate text-xs text-muted">
          {`${kindLabel(row.kind)}${contact} · ${paidLabel(row.paidCount)}`}
        </div>
      </div>
      <div className="flex flex-none flex-col items-end gap-1">
        <span className="money text-[15px] font-semibold whitespace-nowrap text-heading">
          {fmtMinor(row.amountMinor, row.currency)}
        </span>
        <Badge variant="neutral">Finalizada</Badge>
      </div>
    </ListRow>
  );
}
