import Link from "next/link";
import { Plus, Users } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { CommitmentsNav } from "@/components/commitments-nav";
import {
  TotalsStatCard,
  type CurrencyTotal,
} from "@/components/totals-stat-card";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { SegmentedLinks } from "@/components/ui/segmented";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import {
  duplicateNameGroups,
  summarizeContacts,
  type ContactDebtInput,
  type ContactPlanInput,
} from "@/lib/contacts-core";
import { pendingByCurrency, sumAmounts } from "@/lib/debts-core";
import { nextPending, planContactId } from "@/lib/plans-core";
import type { DebtDirection } from "@/lib/domain";
import { ContactList } from "./contact-list";
import {
  buildContactRows,
  duplicateNames,
  filterContactRows,
  parseContactFilter,
} from "./contact-view";

export const dynamic = "force-dynamic";

// Por debajo de esto la lista se abarca de un vistazo y el buscador sobra.
const SEARCH_MIN_CONTACTS = 6;

const FILTERS = [
  { value: "todos", label: "Todos", href: "/contactos" },
  { value: "cobrar", label: "Me deben", href: "/contactos?ver=cobrar" },
  { value: "pagar", label: "Les debo", href: "/contactos?ver=pagar" },
] as const;

const EMPTY_FILTER = {
  cobrar: {
    title: "Nadie te debe ahora mismo",
    description:
      "Cuando anotes una deuda por cobrar, su contacto aparecerá aquí.",
  },
  pagar: {
    title: "No le debes a nadie ahora mismo",
    description:
      "Cuando anotes una deuda por pagar, su contacto aparecerá aquí.",
  },
} as const;

export default async function ContactosPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string | string[] }>;
}) {
  const user = await requireSessionUser();
  const filter = parseContactFilter((await searchParams).ver);

  // Tres consultas fijas, sea cual sea el número de contactos: lo de cada
  // uno se agrega en memoria (summarizeContacts), nunca una consulta por fila.
  const [contacts, debts, plans] = await Promise.all([
    prisma.contact.findMany({
      where: { userId: user.id },
      select: { id: true, name: true, phone: true },
      orderBy: { name: "asc" },
    }),
    prisma.debt.findMany({
      where: { userId: user.id },
      select: {
        contactId: true,
        direction: true,
        status: true,
        totalMinor: true,
        createdAt: true,
        currencyId: true,
        currency: { select: { code: true, decimalPlaces: true } },
        payments: { select: { amountMinor: true, paidAt: true } },
      },
    }),
    // Solo las activas: son las que cuentan en la fila y las únicas con
    // cuota por vencer. De cada una basta su primera cuota pendiente.
    prisma.paymentPlan.findMany({
      where: { userId: user.id, active: true },
      select: {
        contactId: true,
        kind: true,
        active: true,
        amountMinor: true,
        frequency: true,
        currencyId: true,
        createdAt: true,
        debt: { select: { contactId: true } },
        installments: {
          where: { status: "PENDING" },
          select: { dueAt: true, status: true },
          orderBy: { dueAt: "asc" },
          take: 1,
        },
      },
    }),
  ]);

  const debtInputs = debts.map((debt): ContactDebtInput => {
    let lastPaidAt: Date | null = null;
    for (const payment of debt.payments) {
      if (!lastPaidAt || payment.paidAt.getTime() > lastPaidAt.getTime()) {
        lastPaidAt = payment.paidAt;
      }
    }
    return {
      contactId: debt.contactId,
      direction: debt.direction,
      status: debt.status,
      currencyId: debt.currencyId,
      totalMinor: debt.totalMinor,
      paidMinor: sumAmounts(debt.payments),
      createdAt: debt.createdAt,
      lastPaidAt,
    };
  });
  const planInputs = plans.map(
    (plan): ContactPlanInput => ({
      // Un plan de deuda puede no llevar contacto propio: vale el de la deuda.
      contactId: planContactId(plan),
      kind: plan.kind,
      active: plan.active,
      amountMinor: plan.amountMinor,
      frequency: plan.frequency,
      currencyId: plan.currencyId,
      nextDueAt: nextPending(plan.installments)?.dueAt ?? null,
      createdAt: plan.createdAt,
    })
  );

  const currencyById = new Map(
    debts.map((debt) => [debt.currencyId, debt.currency])
  );
  const allRows = buildContactRows(
    contacts,
    summarizeContacts(debtInputs, planInputs),
    currencyById
  );
  const rows = filterContactRows(allRows, filter);

  // Pendiente por moneda de las deudas abiertas. Las monedas no se suman
  // entre sí: cada una es una línea del KPI. Con un filtro puesto solo se
  // enseña su dirección, como en /deudas.
  const openDebts = debtInputs
    .filter((debt) => debt.status === "OPEN")
    .map((debt) => ({
      direction: debt.direction,
      currencyId: debt.currencyId,
      remainingMinor: debt.totalMinor - debt.paidMinor,
    }));
  const totalsFor = (wanted: DebtDirection): CurrencyTotal[] =>
    pendingByCurrency(openDebts, wanted).flatMap((total) => {
      const currency = currencyById.get(total.currencyId);
      return currency ? [{ amountMinor: total.amountMinor, currency }] : [];
    });
  const receivableTotals = filter === "pagar" ? [] : totalsFor("RECEIVABLE");
  const payableTotals = filter === "cobrar" ? [] : totalsFor("PAYABLE");
  // Con una sola dirección solo hay un KPI: en móvil ocupa las dos columnas
  // en vez de dejar media fila vacía.
  const loneStat =
    receivableTotals.length === 0 || payableTotals.length === 0
      ? "col-span-2 @2xl/main:col-span-1"
      : undefined;

  const duplicates = duplicateNames(duplicateNameGroups(contacts), contacts);

  return (
    <Page>
      <ScreenHeader
        title="Contactos"
        subtitle={`${contacts.length} contacto${contacts.length === 1 ? "" : "s"}`}
        actions={
          <Link
            href="/contactos/nuevo"
            className={buttonVariants({ size: "sm" })}
          >
            <Plus className="size-3.5" />
            Nuevo contacto
          </Link>
        }
      />

      <PageBody>
        <CommitmentsNav current="contactos" />

        {(receivableTotals.length > 0 || payableTotals.length > 0) && (
          <StatGrid cols={2}>
            <TotalsStatCard
              label="Me deben"
              totals={receivableTotals}
              className={loneStat}
            />
            <TotalsStatCard
              label="Debo"
              totals={payableTotals}
              className={loneStat}
            />
          </StatGrid>
        )}

        {contacts.length === 0 ? (
          <EmptyState
            icon={Users}
            title="Sin contactos todavía"
            description="Guarda a las personas con las que tienes deudas o mensualidades y verás en un solo lugar lo que hay pendiente con cada una."
            ctaLabel="Nuevo contacto"
            ctaHref="/contactos/nuevo"
          />
        ) : (
          <ContactList
            rows={rows}
            searchable={contacts.length > SEARCH_MIN_CONTACTS}
            toolbar={
              <SegmentedLinks
                ariaLabel="Filtrar contactos"
                options={FILTERS}
                current={filter}
                className="self-start @2xl/main:self-center"
              />
            }
            empty={
              filter === "todos" ? null : (
                <EmptyState compact icon={Users} {...EMPTY_FILTER[filter]} />
              )
            }
          />
        )}

        {duplicates.length > 0 && (
          // Aviso discreto: la BD no impide dos contactos con el mismo nombre
          // (los crea el móvil sin conexión) y se arreglan fusionándolos.
          <Alert
            tone="neutral"
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs font-normal"
          >
            <span className="min-w-0 flex-1 basis-56">
              {duplicates.length === 1
                ? `Hay ${duplicates[0].count} contactos llamados «${duplicates[0].name}».`
                : `Hay contactos con el nombre repetido: ${duplicates
                    .map((dup) => `«${dup.name}»`)
                    .join(", ")}.`}{" "}
              Si son la misma persona, abre uno y usa «Fusionar con otro
              contacto».
            </span>
            <Link
              href={`/contactos/${duplicates[0].id}`}
              className="flex-none font-semibold text-brand-ink hover:text-brand-mid"
            >
              Revisar
            </Link>
          </Alert>
        )}
      </PageBody>
    </Page>
  );
}
