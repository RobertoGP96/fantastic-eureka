"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { fmtDate, fmtRate } from "@/lib/format";

// Gráfico lineal SVG puro (sin librería de charts) para el historial de una
// tasa: línea 2px con lavado de área al 10%, rejilla recesiva, etiqueta
// directa solo en el último punto y capa hover con crosshair + tooltip.
// Colores del sistema: la serie va en `chart-1` (el único acento de los
// gráficos) y todo el texto en tinta `muted` a 11 px, el mínimo de la escala
// (`muted-2` es solo para trazos decorativos, como el crosshair).

export interface RatePoint {
  /** Fecha efectiva en epoch ms (serializable de servidor a cliente). */
  t: number;
  /** Tasa escalada ×10 000. */
  rateScaled: number;
}

interface RateLineChartProps {
  points: RatePoint[]; // orden cronológico ascendente
  fromCode: string;
  toCode: string;
}

const HEIGHT = 220;
const MARGIN = { top: 14, right: 18, bottom: 26, left: 8 };
const SERIES = "var(--color-chart-1)";
const LABEL_SIZE = "11";

// Eje X: día y mes, sin año (la fecha completa del tooltip sí es fmtDate).
const TICK_DATE = new Intl.DateTimeFormat("es", {
  day: "2-digit",
  month: "short",
});

/** Paso "bonito" (1/2/5×10^n) para los ticks del eje Y, en unidades escaladas. */
const niceStep = (raw: number): number => {
  const magnitude = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const norm = raw / magnitude;
  const factor = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10;
  return Math.max(1, factor * magnitude);
};

export function RateLineChart({
  points,
  fromCode,
  toCode,
}: RateLineChartProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const pinned = hoverIndex !== null;

  // En táctil el punto elegido se queda marcado al levantar el dedo (ver
  // onPointerLeave): se suelta al tocar fuera del gráfico.
  useEffect(() => {
    if (!pinned) return;
    const release = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setHoverIndex(null);
      }
    };
    document.addEventListener("pointerdown", release);
    return () => document.removeEventListener("pointerdown", release);
  }, [pinned]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      setWidth(Math.round(w));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const geometry = useMemo(() => {
    if (width === 0 || points.length === 0) return null;

    const values = points.map((p) => p.rateScaled);
    const rawMin = Math.min(...values);
    const rawMax = Math.max(...values);
    // Acolchado vertical del 8% (mínimo 1 unidad escalada) para que la línea
    // no toque los bordes; también resuelve las series planas.
    const pad = Math.max(1, Math.round((rawMax - rawMin) * 0.08));
    const yMin = Math.max(0, rawMin - pad);
    const yMax = rawMax + pad;

    const t0 = points[0].t;
    const t1 = points[points.length - 1].t;
    const tSpan = t1 - t0;

    const innerW = Math.max(1, width - MARGIN.left - MARGIN.right);
    const innerH = HEIGHT - MARGIN.top - MARGIN.bottom;

    const x = (t: number) =>
      // Un solo punto → centrado; varios → escala proporcional al tiempo.
      tSpan === 0
        ? MARGIN.left + innerW / 2
        : MARGIN.left + ((t - t0) / tSpan) * innerW;
    const y = (value: number) =>
      MARGIN.top + (1 - (value - yMin) / (yMax - yMin)) * innerH;

    const coords = points.map((p) => ({
      x: x(p.t),
      y: y(p.rateScaled),
    }));

    const linePath = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const baselineY = MARGIN.top + innerH;
    const areaPath =
      coords.length > 1
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY} L${coords[0].x.toFixed(1)},${baselineY} Z`
        : null;

    // Ticks Y en números redondos dentro del dominio acolchado.
    const step = niceStep((yMax - yMin) / 3);
    const ticks: number[] = [];
    for (let v = Math.ceil(yMin / step) * step; v <= yMax; v += step) {
      ticks.push(v);
    }

    return { coords, linePath, areaPath, baselineY, ticks, y };
  }, [points, width]);

  if (points.length === 0) return null;

  const last = points[points.length - 1];
  const active = hoverIndex !== null ? points[hoverIndex] : null;
  const activeCoord =
    geometry && hoverIndex !== null ? geometry.coords[hoverIndex] : null;

  // Sirve para pointermove y pointerdown: con el dedo no hay «hover», y sin
  // el pointerdown un toque no llegaba a mostrar ningún valor.
  const pickNearest = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!geometry) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - rect.left;
    let nearest = 0;
    let best = Infinity;
    geometry.coords.forEach((c, i) => {
      const d = Math.abs(c.x - px);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    setHoverIndex(nearest);
  };

  return (
    // El alto se reserva desde el primer render: el SVG no se pinta hasta
    // medir el ancho y, sin esto, la tarjeta daba un salto al aparecer.
    <div ref={containerRef} className="relative" style={{ height: HEIGHT }}>
      {geometry && (
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`Evolución de la tasa ${fromCode} a ${toCode}: ${points.length} registros, última ${fmtRate(last.rateScaled)}`}
          className="block touch-pan-y select-none"
          onPointerMove={pickNearest}
          onPointerDown={pickNearest}
          onPointerLeave={(e) => {
            // Al levantar el dedo el navegador también dispara pointerleave:
            // en táctil el valor se queda a la vista.
            if (e.pointerType !== "touch") setHoverIndex(null);
          }}
          // Un scroll vertical que empieza con el dedo sobre el gráfico (el
          // SVG es touch-pan-y) dispara pointerdown y luego pointercancel: sin
          // esto el tooltip quedaba fijado en un punto que nadie tocó.
          onPointerCancel={() => setHoverIndex(null)}
        >
          {/* Rejilla recesiva: hairline por tick Y, valor en tinta muted */}
          {geometry.ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={MARGIN.left}
                x2={width - MARGIN.right}
                y1={geometry.y(tick)}
                y2={geometry.y(tick)}
                stroke="var(--color-line-2)"
                strokeWidth="1"
              />
              <text
                x={MARGIN.left}
                y={geometry.y(tick) - 4}
                fontSize={LABEL_SIZE}
                fill="var(--color-muted)"
                className="money"
              >
                {fmtRate(tick)}
              </text>
            </g>
          ))}

          {/* Lavado de área (solo con 2+ puntos) */}
          {geometry.areaPath && (
            <path
              d={geometry.areaPath}
              fill={SERIES}
              opacity="0.1"
            />
          )}

          {/* Línea de la serie */}
          {geometry.coords.length > 1 && (
            <path
              d={geometry.linePath}
              fill="none"
              stroke={SERIES}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Crosshair + punto activo al pasar el dedo/cursor */}
          {activeCoord && (
            <g>
              <line
                x1={activeCoord.x}
                x2={activeCoord.x}
                y1={MARGIN.top}
                y2={geometry.baselineY}
                stroke="var(--color-muted-2)"
                strokeWidth="1"
              />
              <circle
                cx={activeCoord.x}
                cy={activeCoord.y}
                r="5"
                fill={SERIES}
                stroke="var(--color-card)"
                strokeWidth="2"
              />
            </g>
          )}

          {/* Punto final con anillo de superficie + etiqueta directa (solo
              el último valor; el resto vive en ticks, tooltip e historial) */}
          {hoverIndex === null && (
            <g>
              <circle
                cx={geometry.coords[geometry.coords.length - 1].x}
                cy={geometry.coords[geometry.coords.length - 1].y}
                r="4.5"
                fill={SERIES}
                stroke="var(--color-card)"
                strokeWidth="2"
              />
              <text
                x={geometry.coords[geometry.coords.length - 1].x - 8}
                y={geometry.coords[geometry.coords.length - 1].y - 10}
                textAnchor="end"
                fontSize={LABEL_SIZE}
                fontWeight="600"
                fill="var(--color-ink-soft)"
                className="money"
              >
                {fmtRate(last.rateScaled)}
              </text>
            </g>
          )}

          {/* Eje X: primera y última fecha */}
          <text
            x={MARGIN.left}
            y={HEIGHT - 8}
            fontSize={LABEL_SIZE}
            fill="var(--color-muted)"
          >
            {TICK_DATE.format(new Date(points[0].t))}
          </text>
          {points.length > 1 && (
            <text
              x={width - MARGIN.right}
              y={HEIGHT - 8}
              textAnchor="end"
              fontSize={LABEL_SIZE}
              fill="var(--color-muted)"
            >
              {TICK_DATE.format(new Date(last.t))}
            </text>
          )}
        </svg>
      )}

      {/* Tooltip HTML anclado al punto activo (capa flotante: lleva sombra) */}
      {active && activeCoord && geometry && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 rounded-lg border border-line bg-card px-2.5 py-1.5 shadow-popover"
          style={{
            left: Math.min(Math.max(activeCoord.x, 70), width - 70),
            top: Math.max(activeCoord.y - 54, 0),
          }}
        >
          <div className="text-[11px] whitespace-nowrap text-muted">
            {fmtDate(new Date(active.t))}
          </div>
          <div className="money text-sm font-semibold whitespace-nowrap text-heading">
            1 {fromCode} = {fmtRate(active.rateScaled)} {toCode}
          </div>
        </div>
      )}
    </div>
  );
}
