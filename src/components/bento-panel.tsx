"use client";

// Panel bento de gadgets: rejilla de 3 columnas iguales donde el tamaño
// pequeño/mediano/grande ocupa 1/2/3 columnas, reordenable arrastrando desde
// el asa. El orden se persiste en User.dashboardPrefs (mismo array `widgets`
// que edita el sheet «Personalizar Inicio»); en móvil se reordena desde ese
// sheet. Sin `grid-flow-dense`: rellenar huecos cambiaría el orden visual y
// el arrastre dejaría de corresponderse con lo que se ve.

import {
  Children,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from "react";
import { GripHorizontal } from "lucide-react";
import { saveDashboardPrefs } from "@/app/actions/dashboard-actions";
import { SectionHeader } from "@/components/section-header";
import {
  DEFAULT_WIDGET_SIZE,
  type DashboardPrefs,
  type WidgetSize,
} from "@/lib/dashboard-prefs";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

// Container queries (`@…/main`): el panel responde al ancho real de la
// columna de contenido, no al del viewport. Escritorio (`@4xl/main`): 3
// columnas y pequeño/mediano/grande = 1/2/3. Columna intermedia (`@2xl/main`):
// 2 columnas — a ~220 px un gadget pequeño ya no cabe —, así que el mediano
// llena la fila y el grande no pasa de 2. Móvil: todo a 1 columna.
// El hueco de `@4xl/main` (gap-5) es el de las filas de secciones de Inicio:
// con el mismo hueco, 1 y 2 columnas miden lo mismo que sus celdas 4/12 y
// 8/12, y el panel queda alineado con las secciones de debajo.
const GRID_CLASSES =
  "grid grid-cols-1 gap-3 @2xl/main:grid-cols-2 @4xl/main:grid-cols-3 @4xl/main:gap-5";

const SIZE_CLASSES: Record<WidgetSize, string> = {
  sm: "col-span-1",
  md: "@2xl/main:col-span-2",
  lg: "@2xl/main:col-span-2 @4xl/main:col-span-3",
};

// Cada celda es además un contenedor con nombre: el gadget de dentro se
// adapta a SU ancho (`@sm/widget:`, `@3xl/widget:`…) y no al de la página,
// que mide lo mismo para un gadget pequeño que para uno grande. Va en la
// propia celda, sin envoltorio intermedio: bento-panel.test.tsx fija que el
// gadget es hijo directo de la celda.
const CELL_CLASSES =
  "group @container/widget relative min-w-0 transition-opacity";

export function BentoPanel({
  prefs,
  children,
}: {
  prefs: DashboardPrefs;
  children: ReactNode;
}) {
  const { showToast } = useUI();
  const widgets = prefs.widgets;
  const nodes = Children.toArray(children);
  const nodeById = useMemo(
    () => new Map(widgets.map((w, i) => [w.id, nodes[i]])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [widgets, children]
  );

  const [order, setOrder] = useState(() => widgets.map((w) => w.id));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  // Solo el asa arma el arrastre: los botones/enlaces del gadget siguen vivos.
  const [armedId, setArmedId] = useState<string | null>(null);
  const orderBeforeDrag = useRef<string[]>([]);

  // Si el sheet añadió/quitó gadgets, el orden local se re-sincroniza.
  const idsKey = widgets.map((w) => w.id).join("|");
  useEffect(() => {
    setOrder(widgets.map((w) => w.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  const widgetById = useMemo(
    () => new Map(widgets.map((w) => [w.id, w])),
    [widgets]
  );

  const handleDragStart = (id: string) => (event: DragEvent) => {
    event.dataTransfer.effectAllowed = "move";
    orderBeforeDrag.current = order;
    setDraggingId(id);
  };

  const handleDragOver = (overId: string) => (event: DragEvent) => {
    if (!draggingId || draggingId === overId) return;
    event.preventDefault();
    setOrder((prev) => {
      const from = prev.indexOf(draggingId);
      const to = prev.indexOf(overId);
      if (from === -1 || to === -1 || from === to) return prev;
      const next = prev.slice();
      next.splice(to, 0, ...next.splice(from, 1));
      return next;
    });
  };

  const handleDragEnd = async () => {
    const previous = orderBeforeDrag.current;
    const current = order;
    setDraggingId(null);
    setArmedId(null);
    if (previous.join("|") === current.join("|")) return;
    // runAction: sin red la promesa se rechazaba, nadie la recogía y el panel
    // se quedaba mostrando un orden que nunca llegó a guardarse.
    const result = await runAction(() =>
      saveDashboardPrefs({
        sections: prefs.sections,
        widgets: current
          .map((id) => widgetById.get(id))
          .filter((w): w is NonNullable<typeof w> => Boolean(w)),
        accountIds: prefs.accountIds,
      })
    );
    if (!result.success) {
      setOrder(previous);
      showToast(result.error);
    }
  };

  return (
    <section>
      <SectionHeader
        title="Panel"
        action={
          <span className="hidden text-xs text-muted md:block">
            Arrastra el asa para reordenar
          </span>
        }
      />
      <div
        className={GRID_CLASSES}
        onDrop={(event) => event.preventDefault()}
        onDragOver={(event) => {
          if (draggingId) event.preventDefault();
        }}
      >
        {order.map((id) => {
          const widget = widgetById.get(id);
          const node = nodeById.get(id);
          if (!widget || !node) return null;
          return (
            <div
              key={id}
              draggable={armedId === id}
              onDragStart={handleDragStart(id)}
              onDragOver={handleDragOver(id)}
              onDragEnd={() => void handleDragEnd()}
              className={`${CELL_CLASSES} ${
                SIZE_CLASSES[widget.size ?? DEFAULT_WIDGET_SIZE[widget.type]]
              } ${draggingId === id ? "opacity-50" : ""}`}
            >
              <button
                type="button"
                aria-label="Arrastrar para reordenar"
                onPointerDown={() => setArmedId(id)}
                onPointerUp={() => setArmedId(null)}
                className="absolute top-1 left-1/2 z-10 hidden -translate-x-1/2 cursor-grab rounded-md px-2 py-0.5 text-muted opacity-0 transition-opacity group-hover:opacity-100 hover:text-heading focus-visible:opacity-100 active:cursor-grabbing md:block"
              >
                <GripHorizontal className="h-4 w-4" />
              </button>
              {node}
            </div>
          );
        })}
      </div>
    </section>
  );
}
