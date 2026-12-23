// De qué lado del botón se abre un popover con formulario. Radix solo elige
// entre un lado y su opuesto: con el botón a media pantalla, arriba y abajo
// quedan los dos cortos y el formulario se vería por una rendija. A los lados,
// en cambio, puede usar todo el alto de la ventana.

export type PopoverSide = "top" | "bottom" | "left" | "right";

/** Ancho del popover (400 px) y separación con el botón y la ventana. */
const PANEL_WIDTH = 400;
export const POPOVER_GAP = 8;
export const POPOVER_MARGIN = 16;
/** Alto con el que el formulario se maneja bien (más allá, hace scroll). */
const COMFORT_HEIGHT = 480;

export function popoverSide(
  anchor: { top: number; bottom: number; left: number; right: number },
  viewport: { width: number; height: number }
): PopoverSide {
  const reserve = POPOVER_GAP + POPOVER_MARGIN;
  const below = viewport.height - anchor.bottom - reserve;
  const above = anchor.top - reserve;
  if (below >= COMFORT_HEIGHT) return "bottom";
  if (above >= COMFORT_HEIGHT) return "top";

  if (viewport.width - anchor.right - reserve >= PANEL_WIDTH) return "right";
  if (anchor.left - reserve >= PANEL_WIDTH) return "left";
  return below >= above ? "bottom" : "top";
}
