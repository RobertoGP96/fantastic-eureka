import Link from "next/link";
import { Archive, FolderOpen, Plus, Wallet } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { TotalsStatCard } from "@/components/totals-stat-card";
import { EmptyState } from "@/components/empty-state";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { requireSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import {
  latestRatesByCurrency,
  listAccountsWithBalances,
  type AccountWithBalance,
} from "@/lib/balances";
import { consolidatedTotalMinor, totalsByCurrency } from "@/lib/balances-core";
import { fmtMinor, fmtMinorParts } from "@/lib/format";
import { AccountCard, AccountGrid } from "./account-card";

export const dynamic = "force-dynamic";

interface Section {
  key: string;
  name: string | null;
  accounts: AccountWithBalance[];
  subtotalMinor: number | null;
}

// Las acciones secundarias de la cabecera quedan en solo icono cuando la
// columna es estrecha (en un móvil los tres botones con texto no caben junto
// al título); el rótulo sigue en el DOM para lectores de pantalla.
const ACTION_LABEL = "sr-only @xl/main:not-sr-only";

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export default async function CuentasPage() {
  const user = await requireSessionUser();
  const [accounts, groups, base, rates, archivedCount] = await Promise.all([
    listAccountsWithBalances(user.id),
    prisma.accountGroup.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.currency.findFirst({ where: { isBase: true, userId: user.id } }),
    latestRatesByCurrency(user.id),
    prisma.account.count({ where: { userId: user.id, archived: true } }),
  ]);

  const sections: Section[] =
    groups.length > 0
      ? [
          ...groups.map((group) => ({
            key: group.id,
            name: group.name,
            accounts: accounts.filter((a) => a.group?.id === group.id),
            subtotalMinor: null,
          })),
          {
            key: "none",
            name: "Sin grupo",
            accounts: accounts.filter((a) => !a.group),
            subtotalMinor: null,
          },
        ]
      : [{ key: "all", name: null, accounts, subtotalMinor: null }];

  const visible = sections.filter((section) => section.accounts.length > 0);

  // Subtotal por grupo consolidado a la base; se omite si falta alguna tasa
  // (un total parcial engaña).
  if (base) {
    for (const section of visible) {
      const total = consolidatedTotalMinor(section.accounts, base, rates);
      section.subtotalMinor = total.complete ? total.totalMinor : null;
    }
  }

  // Cifras clave de la pantalla, sobre lo que ya está cargado (sin consultas
  // nuevas): el saldo consolidado en la base —con el mismo criterio que
  // Inicio: «—» si falta una tasa— y el total de cada moneda sin convertir.
  const total = base ? consolidatedTotalMinor(accounts, base, rates) : null;
  const totalParts = base && total ? fmtMinorParts(total.totalMinor, base) : null;
  const onlyBase = base
    ? accounts.every((a) => a.currency.id === base.id)
    : false;
  // La base primero; el resto, en el orden en que aparecen las cuentas.
  const currencyTotals = totalsByCurrency(accounts)
    .map((entry) => ({ amountMinor: entry.totalMinor, currency: entry.currency }))
    .sort(
      (a, b) =>
        Number(b.currency.id === base?.id) - Number(a.currency.id === base?.id)
    );
  // Todo en la base: el desglose repetiría la misma cifra que el total.
  const showByCurrency = !onlyBase && currencyTotals.length > 0;
  // Un solo KPI: en móvil ocupa las dos columnas en vez de dejar media fila
  // vacía (mismo recurso que /deudas y /mensualidades).
  const loneStat =
    total && showByCurrency ? undefined : "col-span-2 @2xl/main:col-span-1";

  // Solo cuentan los grupos que se ven: uno vacío no pinta sección y antes
  // el subtítulo decía «3 grupos» sobre dos.
  const shownGroups = visible.filter(
    (section) => section.key !== "none" && section.key !== "all"
  ).length;
  const accountsLabel = plural(accounts.length, "cuenta", "cuentas");

  return (
    <Page>
      <ScreenHeader
        title="Cuentas"
        subtitle={
          shownGroups > 0 ? (
            // Cada dato es indivisible: si no caben los dos, el salto de
            // línea cae entre ellos y no en medio de «3 grupos».
            <>
              <span className="whitespace-nowrap">{accountsLabel}</span> ·{" "}
              <span className="whitespace-nowrap">
                {plural(shownGroups, "grupo", "grupos")}
              </span>
            </>
          ) : (
            accountsLabel
          )
        }
        actions={
          <>
            {archivedCount > 0 && (
              <Link
                href="/cuentas/archivadas"
                title={`Archivadas (${archivedCount})`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                <Archive className="size-3.5" />
                <span className={ACTION_LABEL}>
                  Archivadas ({archivedCount})
                </span>
              </Link>
            )}
            <Link
              href="/cuentas/grupos"
              title="Grupos"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <FolderOpen className="size-3.5" />
              <span className={ACTION_LABEL}>Grupos</span>
            </Link>
            <Link
              href="/cuentas/nueva"
              className={buttonVariants({ size: "sm" })}
            >
              {/* En móvil el «+» se oculta: sin él, título y acciones caben
                  en una sola línea. */}
              <Plus className="hidden size-3.5 @xl/main:block" />
              Nueva cuenta
            </Link>
          </>
        }
      />

      <PageBody className="gap-6">
        {accounts.length === 0 ? (
          <EmptyState
            icon={Wallet}
            title="Sin cuentas todavía"
            description="Crea tu primera cuenta o caja para empezar a registrar movimientos."
            ctaLabel="Crear cuenta"
            ctaHref="/cuentas/nueva"
          />
        ) : (
          <>
            <StatGrid cols={2}>
              {base && total && totalParts && (
                <StatCard
                  label="Saldo total"
                  className={loneStat}
                  value={
                    total.complete
                      ? `${onlyBase ? "" : "≈ "}${totalParts.amount}`
                      : "—"
                  }
                  unit={total.complete ? totalParts.code : undefined}
                  tone={
                    total.complete && total.totalMinor < 0
                      ? "danger"
                      : "default"
                  }
                  // Completo no lleva pie: el «≈» ya dice que es una
                  // conversión y el desglose real va en la tarjeta de al lado.
                  hint={
                    !total.complete ? (
                      <>
                        Falta la tasa de {total.missing.join(", ")} ·{" "}
                        <Link
                          href="/tasas"
                          className="font-semibold text-brand-ink hover:text-brand-mid"
                        >
                          registrar
                        </Link>
                      </>
                    ) : undefined
                  }
                />
              )}
              {showByCurrency && (
                <TotalsStatCard
                  // Sin moneda base no hay consolidado: esta es la única cifra.
                  label={
                    !base && currencyTotals.length === 1
                      ? "Saldo total"
                      : "Por moneda"
                  }
                  totals={currencyTotals}
                  className={loneStat}
                />
              )}
            </StatGrid>

            {visible.map((section) => {
              const tiles = section.accounts.map((account) => (
                <AccountCard key={account.id} account={account} />
              ));

              // Sin grupos no hay cabecera que pintar: la rejilla va sola.
              if (!section.name) {
                return <AccountGrid key={section.key}>{tiles}</AccountGrid>;
              }

              // Totales por cada divisa usada en el grupo (sin conversión):
              // visibles aunque falten tasas para el consolidado en base. Si
              // el grupo entero está en la base, el consolidado ya es exacto
              // y las insignias serían redundantes.
              const groupTotals = totalsByCurrency(section.accounts);
              const groupOnlyBase =
                groupTotals.length === 1 &&
                groupTotals[0].currency.id === base?.id;

              return (
                <section key={section.key}>
                  <SectionHeader
                    title={section.name}
                    description={
                      !groupOnlyBase && groupTotals.length > 0 ? (
                        <span className="flex flex-wrap gap-1.5 pt-1">
                          {groupTotals.map((groupTotal) => (
                            <Badge
                              key={groupTotal.currency.id}
                              variant={
                                groupTotal.totalMinor < 0 ? "danger" : "neutral"
                              }
                              className="money"
                            >
                              {fmtMinor(
                                groupTotal.totalMinor,
                                groupTotal.currency
                              )}
                            </Badge>
                          ))}
                        </span>
                      ) : undefined
                    }
                    action={
                      base && section.subtotalMinor !== null ? (
                        // self-start + leading-6: el subtotal se alinea con
                        // el nombre del grupo aunque debajo haya insignias.
                        <span
                          className={`money flex-none self-start text-sm leading-6 font-semibold ${
                            section.subtotalMinor < 0
                              ? "text-danger"
                              : "text-heading"
                          }`}
                          title={`Consolidado en ${base.code}`}
                        >
                          {groupOnlyBase ? "" : "≈ "}
                          {fmtMinor(section.subtotalMinor, base)}
                        </span>
                      ) : undefined
                    }
                  />
                  <AccountGrid>{tiles}</AccountGrid>
                </section>
              );
            })}
          </>
        )}
      </PageBody>
    </Page>
  );
}
