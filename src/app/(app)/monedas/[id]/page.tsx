import { notFound } from "next/navigation";
import { Smartphone } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import {
  DenominationForm,
  DenominationGrid,
  type DenominationItem,
} from "./denomination-manager";
import { CurrencyKindEditor } from "./currency-kind-editor";

export const dynamic = "force-dynamic";

export default async function MonedaDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const currency = await prisma.currency.findFirst({
    where: { id, userId: user.id },
    include: {
      denominations: {
        orderBy: [{ kind: "asc" }, { valueMinor: "desc" }],
        include: { _count: { select: { countLines: true, txLines: true } } },
      },
    },
  });
  if (!currency) notFound();

  const items: DenominationItem[] = currency.denominations.map((d) => ({
    id: d.id,
    valueMinor: d.valueMinor,
    kind: d.kind,
    active: d.active,
    usageCount: d._count.countLines + d._count.txLines,
  }));

  const isDigital = currency.kind === "DIGITAL";
  const displayCurrency = {
    id: currency.id,
    code: currency.code,
    decimalPlaces: currency.decimalPlaces,
  };

  const subtitle = [
    currency.isBase ? "Moneda base" : null,
    isDigital ? "Digital, sin efectivo" : "Efectivo",
    currency.decimalPlaces === 0
      ? "Sin decimales"
      : `${currency.decimalPlaces} decimales`,
    currency.active ? null : "Oculta",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Page>
      <ScreenHeader
        title={`${currency.code} · ${currency.name}`}
        subtitle={subtitle}
        backHref="/monedas"
      />
      <PageBody>
        {/* Las denominaciones van primero (también en móvil); el alta y la
            clasificación, que se tocan poco, después: columna derecha en
            escritorio. Las dos columnas empiezan por una cabecera de sección
            para que sus primeras tarjetas arranquen a la misma altura. */}
        <div className="grid gap-5 @4xl/main:grid-cols-12 @4xl/main:items-start">
          <div className="min-w-0 @4xl/main:col-span-8">
            {isDigital ? (
              <section>
                <SectionHeader title="Denominaciones" />
                <EmptyState
                  compact
                  icon={Smartphone}
                  title="Moneda digital"
                  description="No existe en efectivo, así que no lleva billetes ni monedas. Cámbiala a efectivo si necesitas denominaciones."
                />
              </section>
            ) : (
              <DenominationGrid
                currency={displayCurrency}
                denominations={items}
              />
            )}
          </div>

          {/* En anchos intermedios las dos secciones se ponen lado a lado. */}
          <div
            className={cn(
              "grid min-w-0 content-start gap-5 @4xl/main:col-span-4",
              !isDigital && "@2xl/main:grid-cols-2 @4xl/main:grid-cols-1"
            )}
          >
            {!isDigital && <DenominationForm currency={displayCurrency} />}
            <CurrencyKindEditor currencyId={currency.id} kind={currency.kind} />
          </div>
        </div>
      </PageBody>
    </Page>
  );
}
