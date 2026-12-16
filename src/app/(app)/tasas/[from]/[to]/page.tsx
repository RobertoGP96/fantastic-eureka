import Link from "next/link";
import { notFound } from "next/navigation";
import { LineChart } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { StatCard, StatGrid } from "@/components/stat-card";
import { EmptyState } from "@/components/empty-state";
import { RateLineChart } from "@/components/rate-line-chart";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { ListCard, ListRow } from "@/components/ui/list";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { fmtDate, fmtRate } from "@/lib/format";
import { invertRateScaled } from "@/lib/money";
import { RateForm } from "../../rate-form";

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

  const [fromCurrency, toCurrency] = await Promise.all([
    prisma.currency.findFirst({ where: { userId: user.id, code: fromCode } }),
    prisma.currency.findFirst({ where: { userId: user.id, code: toCode } }),
  ]);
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
      });

  // Variación frente al registro anterior (puntos escalados → %), con dos
  // decimales como mucho.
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
  const recent = history.slice(-HISTORY_ROWS).reverse();

  // El servicio solo admite tasas entre monedas activas.
  const hiddenCode = !fromCurrency.active
    ? fromCode
    : !toCurrency.active
      ? toCode
      : null;

  // Registrar una tasa de ESTE par, sin volver al listado: el formulario va
  // con el par fijo. Con una moneda oculta se explica por qué no se puede.
  const registerCard =
    hiddenCode === null ? (
      <Card asChild>
        <section>
          <CardHeader>
            <CardTitle>Registrar tasa</CardTitle>
          </CardHeader>
          <RateForm
            currencies={[
              { id: fromCurrency.id, code: fromCode },
              { id: toCurrency.id, code: toCode },
            ]}
            defaultFromId={fromCurrency.id}
            defaultToId={toCurrency.id}
            lockPair
          />
        </section>
      </Card>
    ) : (
      <Alert tone="neutral">
        {hiddenCode} está oculta: muéstrala en{" "}
        <Link
          href="/monedas"
          className="font-semibold text-brand-ink hover:text-brand-mid"
        >
          Monedas
        </Link>{" "}
        para registrar tasas de este par.
      </Alert>
    );

  return (
    <Page>
      {/* La tasa no se repite en el subtítulo: su sitio es la tarjeta «Tasa
          vigente». */}
      <ScreenHeader
        title={`${fromCode} → ${toCode}`}
        subtitle={
          latest
            ? `Actualizada el ${fmtDate(latest.effectiveAt)}`
            : "Sin tasas registradas para este par"
        }
        backHref="/tasas"
      />

      <PageBody>
        {!latest ? (
          // En los dos estados (con y sin registros) las dos columnas
          // empiezan por una tarjeta: sus bordes superiores coinciden.
          <div className="grid gap-5 @4xl/main:grid-cols-12">
            <div className="min-w-0 @4xl/main:col-span-8">
              {inverseLatest ? (
                <EmptyState
                  icon={LineChart}
                  title="Este par se calcula con su inverso"
                  description={`Las conversiones de ${fromCode} a ${toCode} usan la tasa inversa (1 ${toCode} = ${fmtRate(inverseLatest.rateScaled)} ${fromCode}). Registra una directa si quieres seguir aquí su evolución.`}
                  ctaLabel={`Ver ${toCode} → ${fromCode}`}
                  ctaHref={`/tasas/${toCode}/${fromCode}`}
                />
              ) : (
                <EmptyState
                  icon={LineChart}
                  title="Sin tasas para este par"
                  description={`Registra cuántos ${toCode} vale 1 ${fromCode} y aquí verás la tasa vigente, su evolución y el historial.`}
                />
              )}
            </div>
            <div className="min-w-0 @4xl/main:col-span-4">{registerCard}</div>
          </div>
        ) : (
          <>
            {/* Sin inverso representable (tasa enorme) la tarjeta se omite y
                la rejilla pasa a dos columnas. Con las tres, en móvil la tasa
                vigente ocupa la fila entera. */}
            <StatGrid cols={inverseScaled !== null ? 3 : 2}>
              {/* La variación va en gris y no en el chip verde/rojo de
                  StatCard: que una tasa suba no es ni bueno ni malo. */}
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

            <div className="grid gap-5 @4xl/main:grid-cols-12">
              <div className="min-w-0 @4xl/main:col-span-8">
                {history.length === 1 ? (
                  <EmptyState
                    compact
                    icon={LineChart}
                    title="Aún no hay evolución"
                    description="El gráfico aparece cuando el par tiene al menos dos tasas registradas."
                  />
                ) : (
                  <Card asChild>
                    <section>
                      <CardHeader>
                        <CardTitle>Evolución</CardTitle>
                      </CardHeader>
                      <RateLineChart
                        points={chartPoints}
                        fromCode={fromCode}
                        toCode={toCode}
                      />
                    </section>
                  </Card>
                )}
              </div>

              <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-4">
                {registerCard}

                <section>
                  <SectionHeader
                    title="Historial del par"
                    action={
                      history.length > HISTORY_ROWS ? (
                        <span className="flex-none text-xs text-muted">
                          Últimos {HISTORY_ROWS} de {history.length}
                        </span>
                      ) : undefined
                    }
                  />
                  <ListCard>
                    {recent.map((rate) => (
                      <ListRow key={rate.id} className="justify-between">
                        <span className="money min-w-0 text-sm font-medium break-words text-heading">
                          {fmtRate(rate.rateScaled)} {toCode}
                        </span>
                        <span className="flex-none text-xs text-muted">
                          {fmtDate(rate.effectiveAt)}
                        </span>
                      </ListRow>
                    ))}
                  </ListCard>
                </section>
              </div>
            </div>
          </>
        )}
      </PageBody>
    </Page>
  );
}
