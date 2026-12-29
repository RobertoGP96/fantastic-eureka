import Link from "next/link";
import type { ReactNode } from "react";
import {
  Banknote,
  ChevronRight,
  Pencil,
  type LucideIcon,
} from "lucide-react";
import { EntityAvatar } from "@/components/entity-avatar";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard } from "@/components/stat-card";
import { txKindIcon } from "@/components/tx-list";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import {
  TILE_TONE,
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  type CommitmentTone,
} from "@/lib/commitment-tones";
import { toLocalDateISO } from "@/lib/dates";
import { invoiceItemsLabel, invoiceTone } from "@/lib/invoices-core";
import {
  fmtDate,
  fmtDateTime,
  fmtMinor,
  fmtMinorParts,
  fmtRate,
  type DisplayCurrency,
} from "@/lib/format";
import { txTitle } from "@/lib/tx-rows";
import {
  DEBT_DIRECTION_LABELS,
  FREQUENCY_LABELS,
  PLAN_KIND_LABELS,
  TRANSACTION_KIND_LABELS,
  isCashLikeType,
  type DebtDirection,
  type Frequency,
  type PlanKind,
  type TransactionKind,
} from "@/lib/domain";
import { cn } from "@/lib/utils";

// Vista del detalle de un movimiento. La página (page.tsx) solo lee la BD y
// le pasa el movimiento; separarlas permite probar la vista con datos fijos.

interface LinkedContact {
  id: string;
  name: string;
}

interface LinkedDebt {
  id: string;
  description: string;
  direction: string;
  status: string;
  contact: LinkedContact;
}

interface LinkedPlan {
  id: string;
  description: string;
  kind: string;
  frequency: string;
  active: boolean;
  contact: LinkedContact | null;
  debt: LinkedDebt | null;
}

interface LinkedInvoice {
  /** Gastos de su desglose: se ven en la factura, no aquí. */
  _count: { items: number };
  id: string;
  description: string;
  direction: string;
  status: string;
  contact: LinkedContact | null;
}

/** Lo que la vista necesita de un movimiento (lo cumple la consulta Prisma). */
export interface MovementDetailData {
  id: string;
  kind: string;
  amountMinor: number;
  counterAmountMinor: number | null;
  rateScaled: number | null;
  note: string | null;
  occurredAt: Date;
  createdAt: Date;
  accountId: string;
  account: { id: string; name: string; type: string; archived: boolean };
  counterAccount: {
    id: string;
    name: string;
    currency: DisplayCurrency;
  } | null;
  currency: DisplayCurrency;
  counterCurrency: DisplayCurrency | null;
  category: { name: string } | null;
  /** Arqueo que generó este ajuste (solo en ADJUSTMENT de un conteo). */
  cashCount: { id: string } | null;
  debtPayment: { debt: LinkedDebt } | null;
  invoicePayment: { invoice: LinkedInvoice } | null;
  installment: { plan: LinkedPlan } | null;
  denominationLines: {
    id: string;
    quantity: number;
    denomination: { valueMinor: number; kind: string };
    account: { id: string; name: string };
  }[];
}

function DetailRow({
  label,
  numeric = false,
  children,
}: {
  label: string;
  /** Cifras tabulares (montos y tasas). */
  numeric?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <span className="flex-none text-sm text-muted">{label}</span>
      <span
        className={`min-w-0 text-right text-sm font-medium break-words text-heading ${
          numeric ? "money" : ""
        }`}
      >
        {children}
      </span>
    </div>
  );
}

// Lista de filas divididas dentro de UNA tarjeta, como el resto de listas.
const ROWS_CARD = "divide-y divide-line-2 overflow-hidden";

// Tesela cuadrada de icono. Los tonos salen del mapa único de compromisos
// (verde = me deben / cobro, acento = debo / pago, neutro = ya cerrado); el
// sentido va también en texto en el subtítulo de cada fila.
function Tile({ icon: Icon, tone }: { icon: LucideIcon; tone: CommitmentTone }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 flex-none items-center justify-center rounded-xl",
        TILE_TONE[tone]
      )}
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/** Fila de «Vinculado a»: UN enlace con su flecha. */
function LinkedRow({
  href,
  leading,
  title,
  subtitle,
}: {
  href: string;
  leading: ReactNode;
  title: string;
  subtitle: string;
}) {
  return (
    <Link
      href={href}
      // Anillo hacia dentro: la tarjeta recorta lo que sobresale.
      className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
    >
      {leading}
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">{title}</div>
        <div className="truncate text-xs text-muted">{subtitle}</div>
      </div>
      <ChevronRight className="size-4 flex-none text-muted" />
    </Link>
  );
}

export function MovementDetail({
  tx,
  receipts,
}: {
  tx: MovementDetailData;
  /** Sección «Comprobantes», que arma la página. */
  receipts?: ReactNode;
}) {
  // Desglose por lado (en TRANSFER puede haber salida y entrada); dentro de
  // cada lado, mayor valor primero.
  const breakdownSides = [
    ...new Map(
      tx.denominationLines.map((line) => [line.account.id, line.account])
    ).values(),
  ].map((account) => ({
    account,
    lines: tx.denominationLines
      .filter((line) => line.account.id === account.id)
      .sort(
        (a, b) =>
          a.denomination.kind.localeCompare(b.denomination.kind) ||
          b.denomination.valueMinor - a.denomination.valueMinor
      ),
  }));

  const kindLabel =
    TRANSACTION_KIND_LABELS[tx.kind as TransactionKind] ?? tx.kind;
  const KindIcon = txKindIcon(tx.kind);
  // El mismo título que la fila de los listados: un movimiento se llama
  // igual en la lista y al abrirlo (antes todos eran «Detalle del movimiento»).
  const title = txTitle(tx);
  const dateLabel = fmtDate(tx.occurredAt);
  // Signo desde la cuenta de origen (en TRANSFER el destino recibe aparte).
  const signedMinor =
    tx.kind === "EXPENSE" || tx.kind === "TRANSFER"
      ? -tx.amountMinor
      : tx.amountMinor;
  const amount = fmtMinorParts(signedMinor, tx.currency);
  const isTransfer = tx.kind === "TRANSFER";
  // Moneda del otro lado. En transferencias antiguas counterCurrencyId quedó
  // en null: vale la de la cuenta de destino (si no, el monto recibido salía
  // con el código de la moneda de origen).
  const counterCurrency =
    tx.counterCurrency ??
    (isTransfer ? tx.counterAccount?.currency : null) ??
    tx.currency;
  // INCOME/EXPENSE multi-moneda: el original quedó en counterAmountMinor.
  const crossCurrency =
    !isTransfer && tx.counterAmountMinor !== null && tx.counterCurrency;
  // El monto principal ya es la cifra de arriba: lo recibido solo se detalla
  // cuando NO es ese mismo monto (transferencia entre monedas).
  const receivedDiffers =
    isTransfer &&
    tx.counterAmountMinor !== null &&
    (counterCurrency.code !== tx.currency.code ||
      tx.counterAmountMinor !== tx.amountMinor);

  // Vínculo con compromisos: abono directo a una deuda o cuota de una
  // mensualidad (que a su vez puede colgar de una deuda): se enlazan las dos.
  const linkedPlan = tx.installment?.plan ?? null;
  const linkedDebt = tx.debtPayment?.debt ?? linkedPlan?.debt ?? null;
  const linkedInvoice = tx.invoicePayment?.invoice ?? null;
  // El contacto es el de la deuda o, si no hay, el de la mensualidad suelta o
  // el de la factura.
  const linkedContact =
    linkedDebt?.contact ??
    linkedPlan?.contact ??
    linkedInvoice?.contact ??
    null;

  // Corrección de equivocaciones: editar (salvo ajustes) y eliminar (salvo el
  // ajuste de un arqueo, que vive ligado a su conteo).
  const isAdjustment = tx.kind === "ADJUSTMENT";
  const fromCashCount = isAdjustment && !!tx.cashCount;
  const canEdit = !isAdjustment;
  const canDelete = !fromCashCount;
  const canCountAgain =
    isCashLikeType(tx.account.type) && !tx.account.archived;

  // «Registrado el» solo aporta cuando el movimiento se anotó otro día.
  const registeredLater =
    toLocalDateISO(tx.createdAt) !== toLocalDateISO(tx.occurredAt);

  return (
    <Page>
      <ScreenHeader
        title={title}
        // Sin categoría el título ya es el tipo («Gasto»): no se repite.
        subtitle={
          title === kindLabel ? dateLabel : `${kindLabel} · ${dateLabel}`
        }
        backHref="/movimientos"
        actions={
          canEdit && (
            <Link
              href={`/movimientos/${tx.id}/editar`}
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Pencil className="size-3.5" />
              Editar
            </Link>
          )
        }
      />

      <PageBody>
        {/* Misma anatomía que el detalle de cuenta: la cifra abre la columna
            principal y lo relacionado y el borrado van en la lateral (en
            móvil, debajo, en este mismo orden).
            grid-cols-1: en móvil la columna tiene mínimo 0, así ningún hijo
            suelto la ensancha más allá de la pantalla. */}
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12 @4xl/main:items-start">
          <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-8">
            {/* El tipo es el rótulo de la cifra; la insignia dice de qué
                cuenta sale o a cuál entra. El monto NO se repite en las filas
                de abajo. Positivo en verde, como en los listados. */}
            <StatCard
              size="lg"
              label={kindLabel}
              value={`${signedMinor > 0 ? "+" : ""}${amount.amount}`}
              unit={amount.code}
              tone={signedMinor > 0 ? "ok" : "default"}
              hint={
                <Badge className="max-w-full">
                  <KindIcon className="size-3 flex-none" />
                  <span className="truncate">
                    {tx.account.name}
                    {isTransfer && tx.counterAccount
                      ? ` → ${tx.counterAccount.name}`
                      : ""}
                  </span>
                </Badge>
              }
            />

            <Card padding="none" className={ROWS_CARD}>
              <DetailRow label="Fecha">
                {/* Formato corto: el largo («14 de diciembre de 2026 a las
                    18:30») no cabía en una línea a 375 px. */}
                {fmtDateTime(tx.occurredAt)}
              </DetailRow>
              <DetailRow label={isTransfer ? "Cuenta de origen" : "Cuenta"}>
                <Link
                  href={`/cuentas/${tx.account.id}`}
                  className="text-brand-ink hover:text-brand-mid"
                >
                  {tx.account.name}
                </Link>
              </DetailRow>
              {isTransfer && tx.counterAccount && (
                <DetailRow label="Cuenta de destino">
                  <Link
                    href={`/cuentas/${tx.counterAccount.id}`}
                    className="text-brand-ink hover:text-brand-mid"
                  >
                    {tx.counterAccount.name}
                  </Link>
                </DetailRow>
              )}
              {receivedDiffers && (
                <DetailRow label="Monto recibido" numeric>
                  {fmtMinor(tx.counterAmountMinor!, counterCurrency)}
                </DetailRow>
              )}
              {crossCurrency && (
                <DetailRow label="Monto original" numeric>
                  {fmtMinor(tx.counterAmountMinor!, tx.counterCurrency!)}
                </DetailRow>
              )}
              {tx.rateScaled !== null &&
                counterCurrency.code !== tx.currency.code && (
                  <DetailRow label="Tasa aplicada" numeric>
                    1 {tx.currency.code} = {fmtRate(tx.rateScaled)}{" "}
                    {counterCurrency.code}
                  </DetailRow>
                )}
              {tx.category && (
                <DetailRow label="Categoría">{tx.category.name}</DetailRow>
              )}
              {tx.note && tx.note !== title && (
                // La nota va en bloque y alineada a la izquierda: a la
                // derecha, un texto de varias líneas no se leía. Si ya hace
                // de título (ajustes: «Saldo inicial») no se repite.
                <div className="flex flex-col gap-1 px-4 py-3">
                  <span className="text-sm text-muted">Nota</span>
                  <p className="text-sm font-medium break-words whitespace-pre-line text-heading">
                    {tx.note}
                  </p>
                </div>
              )}
              {registeredLater && (
                <DetailRow label="Registrado el">
                  {fmtDateTime(tx.createdAt)}
                </DetailRow>
              )}
            </Card>

            {breakdownSides.length > 0 && (
              <section>
                <SectionHeader title="Desglose de denominaciones" />
                <div className="flex flex-col gap-3">
                  {breakdownSides.map((side) => {
                    const isOrigin = side.account.id === tx.account.id;
                    const sideCurrency = isOrigin
                      ? tx.currency
                      : counterCurrency;
                    const enters = tx.kind === "INCOME" || !isOrigin;
                    return (
                      <Card
                        key={side.account.id}
                        padding="none"
                        className={ROWS_CARD}
                      >
                        <div className="px-4 py-2.5 text-xs font-medium text-muted">
                          {enters ? "Entra en" : "Sale de"} «{side.account.name}»
                        </div>
                        {side.lines.map((line) => (
                          <div
                            key={line.id}
                            className="flex items-baseline justify-between gap-3 px-4 py-2.5"
                          >
                            <span className="money text-sm font-medium text-heading">
                              {fmtMinor(line.denomination.valueMinor, sideCurrency)}
                              <span className="font-normal text-muted">
                                {" "}
                                × {line.quantity}
                              </span>
                            </span>
                            <span className="money text-sm font-semibold text-heading">
                              {fmtMinor(
                                line.denomination.valueMinor * line.quantity,
                                sideCurrency
                              )}
                            </span>
                          </div>
                        ))}
                      </Card>
                    );
                  })}
                </div>
              </section>
            )}

            {receipts}
          </div>

          <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-4">
            {(linkedDebt || linkedPlan || linkedInvoice) && (
              <Card padding="none" className="min-w-0 overflow-hidden">
                <CardTitle className="px-4 pt-4 pb-3">Vinculado a</CardTitle>
                <div className="divide-y divide-line-2 border-t border-line-2">
                  {linkedDebt && (
                    <LinkedRow
                      href={`/deudas/${linkedDebt.id}`}
                      leading={
                        <Tile
                          icon={debtIcon(linkedDebt.direction)}
                          tone={debtTone(linkedDebt.direction, linkedDebt.status)}
                        />
                      }
                      title={linkedDebt.description}
                      subtitle={`Deuda · ${
                        DEBT_DIRECTION_LABELS[
                          linkedDebt.direction as DebtDirection
                        ] ?? linkedDebt.direction
                      }`}
                    />
                  )}
                  {linkedPlan && (
                    <LinkedRow
                      href={`/mensualidades/${linkedPlan.id}`}
                      leading={
                        <Tile
                          icon={planIcon(linkedPlan.kind)}
                          tone={planTone(linkedPlan.kind, {
                            active: linkedPlan.active,
                          })}
                        />
                      }
                      title={linkedPlan.description}
                      subtitle={[
                        "Mensualidad",
                        PLAN_KIND_LABELS[linkedPlan.kind as PlanKind] ??
                          linkedPlan.kind,
                        FREQUENCY_LABELS[linkedPlan.frequency as Frequency] ??
                          linkedPlan.frequency,
                      ].join(" · ")}
                    />
                  )}
                  {linkedInvoice && (
                    <LinkedRow
                      href={`/facturas/${linkedInvoice.id}`}
                      leading={
                        <Tile
                          icon={debtIcon(linkedInvoice.direction)}
                          tone={invoiceTone(linkedInvoice.direction, {
                            status: linkedInvoice.status,
                          })}
                        />
                      }
                      title={linkedInvoice.description}
                      subtitle={[
                        "Factura",
                        DEBT_DIRECTION_LABELS[
                          linkedInvoice.direction as DebtDirection
                        ] ?? linkedInvoice.direction,
                        linkedInvoice._count.items > 0 &&
                          invoiceItemsLabel(
                            linkedInvoice.direction,
                            linkedInvoice._count.items
                          ),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    />
                  )}
                  {linkedContact && (
                    <LinkedRow
                      href={`/contactos/${linkedContact.id}`}
                      leading={<EntityAvatar name={linkedContact.name} />}
                      title={linkedContact.name}
                      subtitle="Contacto"
                    />
                  )}
                </div>
              </Card>
            )}

            {fromCashCount && (
              // Sin «Editar» ni «Eliminar» hace falta decir por qué.
              <Card className="flex min-w-0 flex-col gap-2.5">
                <div className="flex items-center gap-3">
                  <Tile icon={Banknote} tone="neutral" />
                  <CardTitle>Ajuste de un arqueo</CardTitle>
                </div>
                <p className="text-xs text-muted">
                  Lo generó un arqueo de «{tx.account.name}» para igualar el
                  saldo con el efectivo contado. Por eso no se puede editar ni
                  eliminar: si no es correcto, se corrige con un nuevo arqueo.
                </p>
                {canCountAgain && (
                  <Link
                    href={`/conteo/${tx.account.id}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                      className: "self-start",
                    })}
                  >
                    Hacer arqueo
                  </Link>
                )}
              </Card>
            )}

            {canDelete && (
              <div className="flex min-w-0 flex-col items-end gap-2">
                {isAdjustment && (
                  <p className="w-full text-xs text-muted">
                    Los ajustes no se editan; si este no es correcto, solo se
                    puede eliminar.
                  </p>
                )}
                <DeleteEntityButton kind="transaction" targetId={tx.id} />
              </div>
            )}
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
