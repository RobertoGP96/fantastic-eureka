import Link from "next/link";
import { Plus, UsersRound } from "lucide-react";
import { ContactForm } from "@/components/contact-form";
import { EmptyState } from "@/components/empty-state";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ScreenHeader } from "@/components/screen-header";
import { DebtsTabs } from "@/components/section-tabs";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedLinks } from "@/components/ui/segmented";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { contactBalances } from "@/lib/contacts-core";
import { daysUntil, dueLabel } from "@/lib/dates";
import { fmtMinor } from "@/lib/format";
import { panelHref } from "@/lib/panel-core";
import { dueTone } from "@/lib/plans-core";
import {
  compareContactsByUrgency,
  contactPlanSummary,
  duplicateNames,
  parseContactFilter,
  type ContactUrgency,
} from "./contact-view";
import { ContactsBrowser, type ContactRow } from "./contacts-browser";
import { MERGE_CONTACT_PANEL } from "./[id]/panels";

export const dynamic = "force-dynamic";

/** Nombre del drawer de alta (`/contactos#panel=nuevo-contacto`). */
const NEW_CONTACT_PANEL = "nuevo-contacto";

// El filtro vive en la URL (`?ver=`), como `?dir=` en /deudas.
const FILTERS = [
  { value: "todos", label: "Todos", href: "/contactos" },
  { value: "cobrar", label: "Me deben", href: "/contactos?ver=cobrar" },
  { value: "pagar", label: "Les debo", href: "/contactos?ver=pagar" },
] as const;

export default async function ContactosPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string | string[] }>;
}) {
  const user = await requireSessionUser();
  const filter = parseContactFilter((await searchParams).ver);

  // Tres consultas fijas, sea cual sea el número de contactos.
  const [contacts, currencies, plans] = await Promise.all([
    prisma.contact.findMany({
      where: { userId: user.id },
      include: {
        debts: {
          select: {
            direction: true,
            status: true,
            currencyId: true,
            totalMinor: true,
            payments: { select: { amountMinor: true } },
          },
        },
      },
    }),
    prisma.currency.findMany({
      where: { userId: user.id },
      select: { id: true, code: true, decimalPlaces: true },
    }),
    // Mensualidades activas con su próxima cuota pendiente: propias del
    // contacto o de una de sus deudas (su contacto efectivo es el de la deuda).
    prisma.paymentPlan.findMany({
      where: { userId: user.id, active: true },
      select: {
        contactId: true,
        debt: { select: { contactId: true } },
        installments: {
          where: { status: "PENDING" },
          select: { dueAt: true },
          orderBy: { dueAt: "asc" },
          take: 1,
        },
      },
    }),
  ]);
  const currencyById = new Map(currencies.map((c) => [c.id, c]));
  const planSummary = contactPlanSummary(
    plans.map((plan) => ({
      contactId: plan.contactId,
      debt: plan.debt,
      nextDueAt: plan.installments[0]?.dueAt ?? null,
    }))
  );

  const rows: ContactRow[] = contacts
    .map((contact) => {
      const balances = contactBalances(
        contact.debts.map((debt) => ({
          direction: debt.direction,
          status: debt.status,
          currencyId: debt.currencyId,
          totalMinor: debt.totalMinor,
          paidMinor: debt.payments.reduce((sum, p) => sum + p.amountMinor, 0),
        }))
      );
      const format = (currencyId: string, amount: number) => {
        const currency = currencyById.get(currencyId);
        return currency ? fmtMinor(amount, currency) : null;
      };
      const summary = planSummary.get(contact.id);
      const nextDueAt = summary?.nextDueAt ?? null;

      const row: ContactRow = {
        id: contact.id,
        name: contact.name,
        phone: contact.phone,
        receivable: balances
          .filter((b) => b.receivableMinor > 0)
          .map((b) => format(b.currencyId, b.receivableMinor))
          .filter((text): text is string => text !== null),
        payable: balances
          .filter((b) => b.payableMinor > 0)
          .map((b) => format(b.currencyId, b.payableMinor))
          .filter((text): text is string => text !== null),
        openDebts: contact.debts.filter((debt) => debt.status === "OPEN")
          .length,
        activePlans: summary?.activePlans ?? 0,
        // «Hoy» se resuelve AQUÍ (zona de la app): la lista es un componente
        // cliente y en el navegador la zona horaria puede dar otro día.
        due: nextDueAt
          ? {
              label: dueLabel(nextDueAt),
              tone: dueTone(daysUntil(nextDueAt)),
            }
          : null,
      };
      const urgency: ContactUrgency = {
        name: contact.name,
        hasBalance: balances.length > 0,
        largestPendingMinor: Math.max(
          0,
          ...balances.map((b) => Math.max(b.receivableMinor, b.payableMinor))
        ),
        nextDueAt,
      };
      return { row, urgency };
    })
    // Lo que corre prisa arriba: cuota más cercana, luego mayor pendiente;
    // quien no tiene nada abierto, al final y por orden alfabético.
    .sort((a, b) => compareContactsByUrgency(a.urgency, b.urgency))
    .map(({ row }) => row);

  // Los recuentos de la cabecera son de TODOS los contactos, no del filtro.
  const withBalance = rows.filter(
    (row) => row.receivable.length + row.payable.length > 0
  ).length;
  const visible =
    filter === "cobrar"
      ? rows.filter((row) => row.receivable.length > 0)
      : filter === "pagar"
        ? rows.filter((row) => row.payable.length > 0)
        : rows;
  const duplicates = filter === "todos" ? duplicateNames(rows) : [];

  const filterNav = (
    <SegmentedLinks
      ariaLabel="Filtrar contactos"
      options={FILTERS}
      current={filter}
      className="self-start"
    />
  );

  return (
    <Page>
      <ScreenHeader
        title="Contactos"
        subtitle={`${rows.length} contacto${rows.length === 1 ? "" : "s"}${
          withBalance > 0 ? ` · ${withBalance} con saldo pendiente` : ""
        }`}
        actions={
          <PanelButton
            panel={NEW_CONTACT_PANEL}
            className={buttonVariants({ size: "sm" })}
          >
            <Plus className="size-3.5" />
            Nuevo contacto
          </PanelButton>
        }
      />

      <PageBody>
        <DebtsTabs current="/contactos" />

        {rows.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title="Sin contactos"
            description="Las personas a las que les debes o que te deben. Se crean solas al anotar una deuda, o puedes añadirlas aquí."
            cta={
              <PanelButton
                panel={NEW_CONTACT_PANEL}
                className={buttonVariants()}
              >
                Nuevo contacto
              </PanelButton>
            }
          />
        ) : visible.length === 0 ? (
          // El filtro no deja a nadie: sin buscador, que no tendría qué buscar.
          <>
            {filterNav}
            <Card className="py-6 text-center text-sm text-muted">
              {filter === "cobrar"
                ? "Nadie te debe ahora mismo."
                : "No le debes a nadie ahora mismo."}
            </Card>
          </>
        ) : (
          <ContactsBrowser contacts={visible} toolbar={filterNav} />
        )}

        {duplicates.length > 0 && (
          // Aviso discreto, no un encabezado: los duplicados no son un error
          // (los antiguos y los que entran del teléfono) y se arreglan
          // fusionando. UN solo enlace, que no lleva el nombre del contacto:
          // cada fila de la lista sigue siendo el único enlace con su nombre.
          <Card
            role="note"
            className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-soft"
          >
            <p className="min-w-0 flex-1 basis-60">
              {duplicates.length === 1
                ? `Hay ${duplicates[0].count} contactos llamados «${duplicates[0].name}».`
                : `Hay contactos con el nombre repetido: ${duplicates
                    .map((group) => `«${group.name}»`)
                    .join(", ")}.`}{" "}
              Si son la misma persona, fusiónalos.
            </p>
            <Link
              href={panelHref(
                `/contactos/${duplicates[0].id}`,
                MERGE_CONTACT_PANEL
              )}
              className="rounded-md font-semibold text-brand-ink hover:text-brand-mid focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              Revisar
            </Link>
          </Card>
        )}
      </PageBody>

      <PanelDrawer panel={NEW_CONTACT_PANEL} title="Nuevo contacto">
        <ContactForm />
      </PanelDrawer>
    </Page>
  );
}
