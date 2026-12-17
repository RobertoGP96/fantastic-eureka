import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight, LineChart, Plus } from "lucide-react";
import { SplitLayout } from "@/components/content-grid";
import { EmptyState } from "@/components/empty-state";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { RateForm } from "@/components/rate-form";
import { RateLineChart } from "@/components/rate-line-chart";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { SectionHeader } from "@/components/section-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { fmtDate, fmtRate } from "@/lib/format";
import { invertRateScaled } from "@/lib/money";
import { NEW_RATE_PANEL } from "../../panels";

export const dynamic = "force-dynamic";

// Filas del historial del par (el gráfico sí usa todos los registros).
const HISTORY_ROWS = 30;

export default async function TasaDetallePage({
  params,
}: {
  params: Promise<{ from: string; to: string }>;
}) {
  const user = await requireSessionUser();
  const { from, to } = await params;
  const fromCode = decodeURIComponent(from).toUpperCase();
  const toCode = decodeURIComponent(to).toUpperCase();

  // Solo las dos monedas del par: el formulario «Registrar tasa» que hospeda
  // esta página va con el par fijo y no necesita más opciones.
  const currencies = await prisma.currency.findMany({
    where: { userId: user.id, code: { in: [fromCode, toCode] } },
    select: { id: true, code: true, active: true },
  });
  const fromCurrency = currencies.find((c) => c.code === fromCode);
  const toCurrency = currencies.find((c) => c.code === toCode);
  if (!fromCurrency || !toCurrency || fromCurrency.id === toCurrency.id) {
    notFound();
  }

  const history = await prisma.exchangeRate.findMany({
    where: {
      userId: user.id,
      fromCurrencyId: fromCurrency.id,
      toCurrencyId: toCurrency.id,
    },
    orderBy: { effectiveAt: "asc" },
  });

  const latest = history.at(-1) ?? null;
  const previous = history.at(-2) ?? null;

  // Par sin registros: si el inverso sí los tiene, las conversiones ya se
  // resuelven con él y el vacío debe decirlo en vez de parecer un error.
  const inverseLatest = latest
    ? null
    : await prisma.exchangeRate.findFirst({
        where: {
          userId: user.id,
          fromCurrencyId: toCurrency.id,
          toCurrencyId: fromCurrency.id,
        },
        orderBy: { effectiveAt: "desc" },
        select: { rateScaled: true },
      });

  // El servicio rechaza una tasa con una moneda oculta: en vez de dejar
  // rellenar el formulario para acabar en «Moneda no válida», no se ofrece y
  // se explica cómo desbloquearlo.
  const hiddenCode = !fromCurrency.active
    ? fromCode
    : !toCurrency.active
      ? toCode
      : null;

  // Variación frente al registro anterior (puntos escalados → %), con dos
  // decimales como mucho. Va en gris: que una tasa suba no es ni bueno ni
  // malo (depende de qué lado del par tengas), así que no lleva verde/rojo.
  const deltaScaled =
    latest && previous ? latest.rateScaled - previous.rateScaled : null;
  const deltaPct =
    deltaScaled !== null && previous && previous.rateScaled > 0
      ? Number(((deltaScaled / previous.rateScaled) * 100).toFixed(2))
      : null;

  let inverseScaled: number | null = null;
  if (latest) {
    try {
      inverseScaled = invertRateScaled(latest.rateScaled);
    } catch {
      inverseScaled = null;
    }
  }

  const chartPoints = history.map((rate) => ({
    t: rate.effectiveAt.getTime(),
    rateScaled: rate.rateScaled,
  }));

  const shownHistory = history.slice(-HISTORY_ROWS).reverse();

  // Una sola forma de abrir el drawer, repetida en la cabecera y en los
  // vacíos. Con una moneda oculta no existe (ni el drawer tampoco).
  const registerButton = (label: string, withIcon: boolean) =>
    hiddenCode ? null : (
      <PanelButton
        panel={NEW_RATE_PANEL}
        className={buttonVariants({ size: "sm" })}
      >
        {withIcon && <Plus className="size-3.5" />}
        {label}
      </PanelButton>
    );

  return (
    <Page>
      <ScreenHeader
        title={`${fromCode} → ${toCode}`}
        // La cifra vive en la tarjeta «Tasa vigente»: aquí solo su fecha.
        subtitle={
          latest
            ? `Actualizada el ${fmtDate(latest.effectiveAt)}`
            : "Sin tasas registradas"
        }
        backHref="/tasas"
        actions={registerButton("Nueva", true) ?? undefined}
      />

      <PageBody>
        {hiddenCode && (
          <p className="rounded-xl bg-subtle px-3.5 py-2.5 text-sm text-ink-soft">
            {hiddenCode} está oculta: muéstrala en{" "}
            <Link
              href="/monedas"
              className="font-semibold text-brand-ink hover:text-brand-mid"
            >
              Monedas
            </Link>{" "}
            para registrar tasas de este par.
          </p>
        )}

        {!latest ? (
          inverseLatest ? (
            <EmptyState
              icon={LineChart}
              title="Este par se calcula con su inverso"
              description={`Las conversiones de ${fromCode} a ${toCode} usan la tasa inversa (1 ${toCode} = ${fmtRate(inverseLatest.rateScaled)} ${fromCode}). Registra una directa si quieres seguir aquí su evolución.`}
              cta={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link
                    href={`/tasas/${toCode}/${fromCode}`}
                    className={buttonVariants({
                      variant: "outline",
                      size: "sm",
                    })}
                  >
                    Ver {toCode} → {fromCode}
                  </Link>
                  {registerButton("Registrar tasa", false)}
                </div>
              }
            />
          ) : (
            <EmptyState
              icon={LineChart}
              title="Sin tasas para este par"
              description={`Registra cuántos ${toCode} vale 1 ${fromCode}; el par inverso se calcula solo.`}
              cta={registerButton("Registrar tasa", false) ?? undefined}
            />
          )
        ) : (
          <>
            {/* Sin inverso representable (tasa enorme) la tarjeta se omite y
                la rejilla pasa a dos columnas. Con las tres, en móvil la tasa
                vigente ocupa la fila entera. */}
            <StatGrid cols={inverseScaled !== null ? 3 : 2}>
              <StatCard
                label="Tasa vigente"
                value={fmtRate(latest.rateScaled)}
                unit={toCode}
                hint={
                  deltaPct !== null ? (
                    <span className="flex flex-wrap items-center gap-1.5">
                      <Badge className="money">
                        {deltaPct > 0 ? "+" : ""}
                        {deltaPct}%
                      </Badge>
                      frente al registro anterior
                    </span>
                  ) : (
                    `por 1 ${fromCode}`
                  )
                }
                className={
                  inverseScaled !== null
                    ? "col-span-2 @2xl/main:col-span-1"
                    : undefined
                }
              />
              {inverseScaled !== null && (
                <StatCard
                  label="Inverso"
                  value={fmtRate(inverseScaled)}
                  unit={fromCode}
                  hint={`por 1 ${toCode}`}
                />
              )}
              <StatCard
                label="Registros"
                value={history.length}
                hint={`desde ${fmtDate(history[0].effectiveAt)}`}
              />
            </StatGrid>

            <SplitLayout
              main={
                <Card asChild>
                  <section>
                    <SectionHeader size="sm" title="Evolución" />
                    {history.length === 1 ? (
                      <p className="py-6 text-center text-sm text-muted">
                        Solo hay un registro — el gráfico aparecerá cuando el
                        par tenga al menos dos tasas.
                      </p>
                    ) : (
                      <RateLineChart
                        points={chartPoints}
                        fromCode={fromCode}
                        toCode={toCode}
                      />
                    )}
                  </section>
                </Card>
              }
              aside={
                <Section
                  title="Historial del par"
                  action={
                    history.length > HISTORY_ROWS ? (
                      <span className="flex-none text-xs text-muted">
                        Últimos {HISTORY_ROWS} de {history.length}
                      </span>
                    ) : undefined
                  }
                >
                  <Card
                    padding="none"
                    className="divide-y divide-line-2 overflow-hidden"
                  >
                    {shownHistory.map((rate) => (
                      <div
                        key={rate.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <span className="money flex min-w-0 items-center gap-1.5 text-sm font-medium text-heading">
                          {fromCode}
                          <ArrowRight className="size-3 flex-none text-muted" />
                          {fmtRate(rate.rateScaled)} {toCode}
                        </span>
                        <span className="flex-none text-xs text-muted">
                          {fmtDate(rate.effectiveAt)}
                        </span>
                      </div>
                    ))}
                  </Card>
                </Section>
              }
            />
          </>
        )}
      </PageBody>

      {!hiddenCode && (
        <PanelDrawer
          panel={NEW_RATE_PANEL}
          title="Registrar tasa"
          description={`Nueva tasa para ${fromCode} → ${toCode}`}
        >
          <RateForm
            currencies={[
              { id: fromCurrency.id, code: fromCode },
              { id: toCurrency.id, code: toCode },
            ]}
            defaultFromId={fromCurrency.id}
            defaultToId={toCurrency.id}
            lockPair
          />
        </PanelDrawer>
      )}
    </Page>
  );
}
