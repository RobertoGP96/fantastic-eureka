"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  addDays,
  addMonths,
  aggregateActivity,
  bucketRange,
  startOfDay,
  startOfMonth,
  startOfWeek,
  type ActivityDelta,
  type ActivityGranularity,
} from "@/lib/account-activity";
import {
  fmtMinor,
  fmtMinorParts,
  fmtSignedMinor,
  type DisplayCurrency,
} from "@/lib/format";
import { pow10 } from "@/lib/money";
import { Card, CardTitle } from "@/components/ui/card";
import { Segmented } from "@/components/ui/segmented";
import { cn } from "@/lib/utils";

// Gráfico de barras SVG puro (sin librería de charts) para la actividad de una
// cuenta: barras espejadas por período — entradas hacia arriba en el color de
// acento, salidas hacia abajo en rojo suave — con extremos redondeados
// anclados a la línea cero, rejilla recesiva, tooltip por columna y control
// segmentado de período (el cambio de período se resuelve en el cliente, sin
// tocar el servidor). Los montos van en tinta neutra: el color solo distingue
// las dos series (y el neto negativo).

interface AccountActivityChartProps {
  /** Deltas de la cuenta en orden cronológico ascendente. */
  deltas: ActivityDelta[];
  currency: DisplayCurrency;
}

const HEIGHT = 240;
const MARGIN = { top: 14, right: 10, bottom: 24, left: 10 };
// Tamaño de las etiquetas del SVG: 11 px es el suelo de la escala tipográfica.
const LABEL_SIZE = "11";

const PERIODS = [
  { key: "7d", label: "7 días", granularity: "day", months: null, days: 6 },
  { key: "1m", label: "1 mes", granularity: "day", months: null, days: 29 },
  { key: "3m", label: "3 meses", granularity: "week", months: null, days: 7 * 12 },
  { key: "1a", label: "1 año", granularity: "month", months: 11, days: null },
  { key: "todo", label: "Todo", granularity: "month", months: null, days: null },
] as const;

type PeriodKey = (typeof PERIODS)[number]["key"];

const PERIOD_OPTIONS: { value: PeriodKey; label: string }[] = PERIODS.map(
  (p) => ({ value: p.key, label: p.label })
);

const DAY_LABEL = new Intl.DateTimeFormat("es", { day: "numeric", month: "short" });
const DAY_FULL = new Intl.DateTimeFormat("es", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
const MONTH_LABEL = new Intl.DateTimeFormat("es", { month: "short" });
const MONTH_FULL = new Intl.DateTimeFormat("es", {
  month: "long",
  year: "numeric",
});

/** Paso "bonito" (1/2/5×10^n) para la rejilla, nunca menor que 1 unidad mayor. */
const niceStep = (raw: number, minStep: number): number => {
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const norm = raw / magnitude;
  const factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return Math.max(minStep, factor * magnitude);
};

/** Monto menor → etiqueta compacta de rejilla en unidades mayores ("4 750"). */
const tickLabel = (minor: number, decimalPlaces: number): string => {
  const major = Math.round(Math.abs(minor) / pow10(decimalPlaces));
  const text = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${minor < 0 ? "-" : ""}${text}`;
};

/** Barra vertical con el extremo de datos redondeado, anclada a la línea cero. */
const barPath = (
  x: number,
  w: number,
  baseY: number,
  valueY: number
): string => {
  const h = Math.abs(baseY - valueY);
  if (h <= 0 || w <= 0) return "";
  const r = Math.min(4.5, w / 2, h);
  const x1 = (x + w).toFixed(1);
  const x0 = x.toFixed(1);
  if (valueY < baseY) {
    // Hacia arriba (entradas)
    const yr = (valueY + r).toFixed(1);
    const y = valueY.toFixed(1);
    return `M${x0},${baseY} L${x0},${yr} Q${x0},${y} ${(x + r).toFixed(1)},${y} L${(x + w - r).toFixed(1)},${y} Q${x1},${y} ${x1},${yr} L${x1},${baseY} Z`;
  }
  // Hacia abajo (salidas)
  const yr = (valueY - r).toFixed(1);
  const y = valueY.toFixed(1);
  return `M${x0},${baseY} L${x0},${yr} Q${x0},${y} ${(x + r).toFixed(1)},${y} L${(x + w - r).toFixed(1)},${y} Q${x1},${y} ${x1},${yr} L${x1},${baseY} Z`;
};

const bucketTick = (startT: number, granularity: ActivityGranularity): string => {
  const d = new Date(startT);
  if (granularity === "month") {
    const label = MONTH_LABEL.format(d);
    return d.getMonth() === 0
      ? `${label} ${String(d.getFullYear() % 100).padStart(2, "0")}`
      : label;
  }
  return DAY_LABEL.format(d);
};

const bucketFullLabel = (
  startT: number,
  endT: number,
  granularity: ActivityGranularity
): string => {
  if (granularity === "day") return DAY_FULL.format(new Date(startT));
  if (granularity === "week")
    return `${DAY_LABEL.format(new Date(startT))} – ${DAY_LABEL.format(
      new Date(addDays(endT, -1))
    )}`;
  return MONTH_FULL.format(new Date(startT));
};

export function AccountActivityChart({
  deltas,
  currency,
}: AccountActivityChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [period, setPeriod] = useState<PeriodKey>("1m");
  // "Ahora" se fija tras montar: en SSR la zona horaria del servidor no es la
  // del usuario y los buckets calculados allí romperían la hidratación.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth(Math.round(w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const view = useMemo(() => {
    if (now === null || deltas.length === 0) return null;
    const def = PERIODS.find((p) => p.key === period) ?? PERIODS[1];
    const fromT =
      def.key === "todo"
        ? startOfMonth(deltas[0].t)
        : def.granularity === "month"
          ? addMonths(startOfMonth(now), -(def.months ?? 0))
          : addDays(
              def.granularity === "week" ? startOfWeek(now) : startOfDay(now),
              -(def.days ?? 0)
            );
    const buckets = aggregateActivity(
      deltas,
      bucketRange(fromT, now, def.granularity)
    );
    let totalIn = 0;
    let totalOut = 0;
    for (const bucket of buckets) {
      totalIn += bucket.inMinor;
      totalOut += bucket.outMinor;
    }
    return { granularity: def.granularity, buckets, totalIn, totalOut };
  }, [deltas, period, now]);

  const geometry = useMemo(() => {
    if (!view || width === 0 || view.buckets.length === 0) return null;
    const { buckets } = view;

    const innerW = Math.max(1, width - MARGIN.left - MARGIN.right);
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;
    const baseY = MARGIN.top + innerH / 2;

    const maxAbs = Math.max(
      1,
      ...buckets.map((b) => Math.max(b.inMinor, b.outMinor))
    );
    // Acolchado del 8% para que la barra más alta no toque el borde.
    const yMax = maxAbs * 1.08;
    const scale = innerH / 2 / yMax;

    const slotW = innerW / buckets.length;
    const barW = Math.min(26, Math.max(2, slotW - 3));

    const bars = buckets.map((bucket, i) => {
      const slotX = MARGIN.left + i * slotW;
      const barX = slotX + (slotW - barW) / 2;
      return {
        slotX,
        centerX: slotX + slotW / 2,
        inPath: barPath(barX, barW, baseY, baseY - bucket.inMinor * scale),
        outPath: barPath(barX, barW, baseY, baseY + bucket.outMinor * scale),
      };
    });

    // Rejilla simétrica en pasos redondos de la unidad mayor.
    const step = niceStep(yMax / 2, pow10(currency.decimalPlaces));
    const ticks: number[] = [];
    for (let v = step; v <= yMax; v += step) ticks.push(v);

    const labelEvery = Math.max(1, Math.ceil(buckets.length / 6));

    return { innerH, baseY, scale, slotW, bars, ticks, labelEvery };
  }, [view, width, currency.decimalPlaces]);

  if (deltas.length === 0) return null;

  const active =
    view && geometry && hoverIndex !== null ? view.buckets[hoverIndex] : null;
  const activeBar =
    geometry && hoverIndex !== null ? geometry.bars[hoverIndex] : null;

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geometry || !view) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left - MARGIN.left;
    const index = Math.min(
      view.buckets.length - 1,
      Math.max(0, Math.floor(px / geometry.slotW))
    );
    setHoverIndex(index);
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <CardTitle>Actividad</CardTitle>
        <Segmented
          size="sm"
          ariaLabel="Período"
          options={PERIOD_OPTIONS}
          value={period}
          onValueChange={(key) => {
            setPeriod(key);
            setHoverIndex(null);
          }}
        />
      </div>

      <div ref={containerRef} className="relative mt-2" style={{ height: HEIGHT }}>
        {view && geometry && (
          <svg
            width={width}
            height={HEIGHT}
            viewBox={`0 0 ${width} ${HEIGHT}`}
            role="img"
            aria-label={`Actividad de la cuenta: entradas ${fmtMinor(view.totalIn, currency)} y salidas ${fmtMinor(view.totalOut, currency)} en el período`}
            className="block touch-pan-y select-none"
            onPointerMove={handlePointerMove}
            onPointerLeave={() => setHoverIndex(null)}
          >
            {/* Rejilla recesiva simétrica con etiquetas en unidades mayores */}
            {geometry.ticks.map((tick) => (
              <g key={tick}>
                {[1, -1].map((sign) => (
                  <line
                    key={sign}
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={geometry.baseY - sign * tick * geometry.scale}
                    y2={geometry.baseY - sign * tick * geometry.scale}
                    stroke="var(--color-line-2)"
                    strokeWidth="1"
                  />
                ))}
                <text
                  x={MARGIN.left}
                  y={geometry.baseY - tick * geometry.scale - 3}
                  fontSize={LABEL_SIZE}
                  fill="var(--color-muted)"
                  className="money"
                >
                  {tickLabel(tick, currency.decimalPlaces)}
                </text>
                <text
                  x={MARGIN.left}
                  y={geometry.baseY + tick * geometry.scale - 3}
                  fontSize={LABEL_SIZE}
                  fill="var(--color-muted)"
                  className="money"
                >
                  {tickLabel(-tick, currency.decimalPlaces)}
                </text>
              </g>
            ))}

            {/* Lavado de la columna activa */}
            {activeBar && (
              <rect
                x={activeBar.slotX}
                y={MARGIN.top}
                width={geometry.slotW}
                height={geometry.innerH}
                fill="var(--color-heading)"
                opacity="0.05"
              />
            )}

            {/* Línea cero */}
            <line
              x1={MARGIN.left}
              x2={width - MARGIN.right}
              y1={geometry.baseY}
              y2={geometry.baseY}
              stroke="var(--color-line)"
              strokeWidth="1"
            />

            {/* Barras: entradas arriba (acento), salidas abajo (rojo suave) */}
            {geometry.bars.map((bar, i) => (
              <g key={view.buckets[i].startT}>
                {bar.inPath && (
                  <path d={bar.inPath} fill="var(--color-chart-1)" />
                )}
                {bar.outPath && (
                  <path d={bar.outPath} fill="var(--color-danger-soft)" />
                )}
              </g>
            ))}

            {/* Eje X: etiquetas espaciadas para no chocar entre sí */}
            {geometry.bars.map((bar, i) =>
              i % geometry.labelEvery === 0 ? (
                <text
                  key={view.buckets[i].startT}
                  x={bar.centerX}
                  y={HEIGHT - 7}
                  textAnchor="middle"
                  fontSize={LABEL_SIZE}
                  fill="var(--color-muted)"
                >
                  {bucketTick(view.buckets[i].startT, view.granularity)}
                </text>
              ) : null
            )}

            {/* Sin actividad en la ventana: el eje queda, el mensaje lo dice */}
            {view.totalIn === 0 && view.totalOut === 0 && (
              <text
                x={width / 2}
                y={geometry.baseY - 12}
                textAnchor="middle"
                fontSize={LABEL_SIZE}
                fill="var(--color-muted)"
              >
                Sin operaciones en este período
              </text>
            )}
          </svg>
        )}

        {/* Tooltip HTML anclado a la columna activa. Es una capa flotante:
            la única pieza del gráfico que lleva sombra. */}
        {view && active && activeBar && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-card px-2.5 py-1.5 shadow-popover"
            style={{
              left: Math.min(Math.max(activeBar.centerX, 90), width - 90),
              top: 2,
            }}
          >
            <div className="text-[11px] whitespace-nowrap text-muted">
              {bucketFullLabel(active.startT, active.endT, view.granularity)}
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="size-2 flex-none rounded-full bg-chart-1" />
              <span className="money text-xs font-semibold text-heading">
                {fmtSignedMinor(active.inMinor, currency)}
              </span>
              <span className="text-[11px] text-muted">entradas</span>
            </div>
            <div className="flex items-center gap-1.5 whitespace-nowrap">
              <span className="size-2 flex-none rounded-full bg-danger-soft" />
              <span className="money text-xs font-semibold text-heading">
                {fmtMinor(-active.outMinor, currency)}
              </span>
              <span className="text-[11px] text-muted">salidas</span>
            </div>
          </div>
        )}
      </div>

      {/* Totales del período (hacen también de leyenda de color) */}
      <div className="mt-3 grid grid-cols-3 gap-2 border-t border-line-2 pt-3">
        <PeriodTotal
          label="Entradas"
          dot="bg-chart-1"
          minor={view ? view.totalIn : null}
          signed
          currency={currency}
        />
        <PeriodTotal
          label="Salidas"
          dot="bg-danger-soft"
          minor={view ? -view.totalOut : null}
          currency={currency}
        />
        <PeriodTotal
          label="Neto"
          minor={view ? view.totalIn - view.totalOut : null}
          signed
          negativeInDanger
          currency={currency}
        />
      </div>
    </Card>
  );
}

/**
 * Un total de la leyenda. Cifra y unidad son dos piezas: en un móvil cada
 * columna mide ~95 px y «+125 000 CUP» se partía por cualquier espacio (el
 * separador de miles es uno). La cifra no se parte nunca; si no cabe con su
 * unidad, baja solo la unidad. Entre ambas va un espacio REAL (el hueco de
 * flex no es texto: «+125 000CUP» al leer o copiar).
 */
function PeriodTotal({
  label,
  dot,
  minor,
  signed = false,
  negativeInDanger = false,
  currency,
}: {
  label: string;
  /** Clase del punto de color que hace de leyenda de la serie. */
  dot?: string;
  /** null mientras «ahora» no está fijado (antes de montar). */
  minor: number | null;
  /** «+» explícito en positivos. */
  signed?: boolean;
  negativeInDanger?: boolean;
  currency: DisplayCurrency;
}) {
  const parts = minor === null ? null : fmtMinorParts(minor, currency);
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
        {dot && <span className={cn("size-2 flex-none rounded-full", dot)} />}
        {label}
      </div>
      {/* min-h-5: reserva la línea de la cifra antes de montar. */}
      <div
        className={cn(
          "money mt-0.5 flex min-h-5 flex-wrap items-baseline gap-x-1 text-sm font-semibold",
          negativeInDanger && minor !== null && minor < 0
            ? "text-danger"
            : "text-heading"
        )}
      >
        {parts && (
          <>
            <span className="whitespace-nowrap">
              {signed && minor !== null && minor > 0 ? "+" : ""}
              {parts.amount}
            </span>{" "}
            <span className="text-[11px] font-medium text-muted">
              {parts.code}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
