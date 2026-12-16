import Link from "next/link";
import { ArrowRight, ArrowRightLeft, Coins } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { EmptyState } from "@/components/empty-state";
import { RateSparkline } from "@/components/rate-sparkline";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ListCard, ListRow } from "@/components/ui/list";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { pairRateSeries } from "@/lib/rates";
import { fmtDate, fmtRate } from "@/lib/format";
import { RateForm } from "./rate-form";
import { Converter } from "./converter";

export const dynamic = "force-dynamic";

// Filas del historial plano (entre todos los pares).
const HISTORY_ROWS = 15;

export default async function TasasPage() {
  const user = await requireSessionUser();
  const [currencies, series] = await Promise.all([
    prisma.currency.findMany({
      where: { userId: user.id },
      orderBy: [{ isBase: "desc" }, { code: "asc" }],
    }),
    pairRateSeries(user.id),
  ]);

  const activeCurrencies = currencies.filter((c) => c.active);
  const base = activeCurrencies.find((c) => c.isBase);
  const codeById = new Map(activeCurrencies.map((c) => [c.id, c.code]));

  // Pares entre monedas ACTIVAS con todos sus registros en orden cronológico:
  // de aquí salen las teselas y el historial (una moneda oculta desaparece de
  // los dos a la vez).
  const pairs = [...series.entries()].flatMap(([key, points]) => {
    const [fromId, toId] = key.split("→");
    const fromCode = codeById.get(fromId);
    const toCode = codeById.get(toId);
    if (!fromCode || !toCode) return [];
    return [{ key, fromCode, toCode, points }];
  });

  // Pares vigentes con su tendencia reciente, del actualizado más reciente al
  // más antiguo.
  const currentPairs = pairs
    .map((pair) => {
      const latest = pair.points[pair.points.length - 1];
      return {
        key: pair.key,
        fromCode: pair.fromCode,
        toCode: pair.toCode,
        rateScaled: latest.rateScaled,
        effectiveAt: latest.effectiveAt,
        // Últimos 12 puntos para el sparkline de la tarjeta.
        trend: pair.points.slice(-12).map((p) => p.rateScaled),
      };
    })
    .sort((a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime());

  // Al conversor le basta la última tasa de cada par.
  const converterPairs = [...series.entries()].map(([key, points]) => {
    const [fromId, toId] = key.split("→");
    return { fromId, toId, rateScaled: points[points.length - 1].rateScaled };
  });

  const allRecords = pairs
    .flatMap((pair) =>
      pair.points.map((p) => ({
        fromCode: pair.fromCode,
        toCode: pair.toCode,
        rateScaled: p.rateScaled,
        effectiveAt: p.effectiveAt,
      }))
    )
    .sort((a, b) => b.effectiveAt.getTime() - a.effectiveAt.getTime());
  const history = allRecords.slice(0, HISTORY_ROWS);

  const formCurrencies = activeCurrencies.map((c) => ({
    id: c.id,
    code: c.code,
  }));

  return (
    <Page>
      <ScreenHeader
        title="Tasas de cambio"
        subtitle={base ? `Moneda base: ${base.code}` : undefined}
        backHref="/mas"
        actions={
          <Link
            href="/monedas"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Coins className="size-3.5" />
            Monedas
          </Link>
        }
      />

      <PageBody>
        {/* Tres hijos en orden de lectura: pares → herramientas → historial.
            En móvil se apilan tal cual (primero el contenido, sin `order-*`);
            en escritorio las herramientas pasan a la columna derecha
            ocupando las dos filas. `grid-rows-[auto_1fr]`: lo que la columna
            derecha tenga de más alto se lo queda la fila del historial, no un
            hueco entre los pares y él. */}
        <div className="grid gap-5 @4xl/main:grid-cols-12 @4xl/main:grid-rows-[auto_1fr]">
          <section className="min-w-0 @4xl/main:col-span-8">
            {/* Las cabeceras de las dos columnas llevan descripción: así sus
                primeras tarjetas arrancan a la misma altura. */}
            <SectionHeader
              title="Pares vigentes"
              description={
                currentPairs.length > 0
                  ? "Toca un par para ver su evolución."
                  : "La última tasa registrada de cada par."
              }
            />
            {currentPairs.length === 0 ? (
              <EmptyState
                compact
                icon={ArrowRightLeft}
                title="Sin tasas todavía"
                description="Registra la primera en «Registrar tasa»; el par inverso se calcula solo."
              />
            ) : (
              <div className="grid grid-cols-1 gap-3 @2xl/main:grid-cols-2">
                {currentPairs.map((pair) => (
                  // Cada par es UN solo enlace a su detalle.
                  <Card key={pair.key} asChild interactive>
                    <Link
                      href={`/tasas/${pair.fromCode}/${pair.toCode}`}
                      className="flex items-center gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 text-xs font-medium text-muted">
                          {pair.fromCode}
                          <ArrowRight className="size-3" />
                          {pair.toCode}
                        </div>
                        <div className="money mt-1 text-[15px] font-semibold break-words text-heading">
                          1 {pair.fromCode} = {fmtRate(pair.rateScaled)}{" "}
                          {pair.toCode}
                        </div>
                        <div className="mt-0.5 text-xs text-muted">
                          {fmtDate(pair.effectiveAt)}
                        </div>
                      </div>
                      <RateSparkline values={pair.trend} />
                    </Link>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Herramientas. En anchos intermedios sus dos tarjetas se ponen
              lado a lado. */}
          <div className="grid min-w-0 content-start gap-5 @2xl/main:grid-cols-2 @4xl/main:col-span-4 @4xl/main:row-span-2 @4xl/main:grid-cols-1">
            <section className="min-w-0">
              <SectionHeader
                title="Registrar tasa"
                description="Queda como la vigente del par."
              />
              <Card>
                <RateForm currencies={formCurrencies} />
              </Card>
            </section>

            <section className="min-w-0">
              <SectionHeader
                title="Conversor rápido"
                description="Usa la última tasa de cada par."
              />
              <Card>
                <Converter
                  currencies={activeCurrencies.map((c) => ({
                    id: c.id,
                    code: c.code,
                    decimalPlaces: c.decimalPlaces,
                  }))}
                  pairs={converterPairs}
                  baseId={base?.id ?? null}
                />
              </Card>
            </section>
          </div>

          {history.length > 0 && (
            <section className="min-w-0 @4xl/main:col-span-8">
              <SectionHeader
                title="Historial"
                action={
                  allRecords.length > HISTORY_ROWS ? (
                    <span className="flex-none text-xs text-muted">
                      Últimos {HISTORY_ROWS}
                    </span>
                  ) : undefined
                }
              />
              <ListCard>
                {history.map((rate, i) => (
                  <ListRow
                    key={`${rate.fromCode}-${rate.toCode}-${rate.effectiveAt.getTime()}-${i}`}
                    className="justify-between"
                  >
                    <span className="money min-w-0 text-sm font-medium break-words text-heading">
                      1 {rate.fromCode} = {fmtRate(rate.rateScaled)}{" "}
                      {rate.toCode}
                    </span>
                    <span className="flex-none text-xs text-muted">
                      {fmtDate(rate.effectiveAt)}
                    </span>
                  </ListRow>
                ))}
              </ListCard>
            </section>
          )}
        </div>
      </PageBody>
    </Page>
  );
}
