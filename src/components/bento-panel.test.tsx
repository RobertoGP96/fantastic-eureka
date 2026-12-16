// Contrato del panel bento: rejilla de 3 columnas iguales en escritorio y
// tamaños pequeño/mediano/grande = 1/2/3 columnas (petición del usuario,
// 2026-11-27). jsdom no maqueta, así que se resuelven las clases de Tailwind
// por punto de corte como lo haría el navegador (min-width: manda la variante
// mayor que aplique).
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { saveDashboardPrefs } from "@/app/actions/dashboard-actions";
import type { DashboardPrefs } from "@/lib/dashboard-prefs";
import { CONNECTION_ERROR } from "@/lib/run-action";
import { UIProvider, useUI } from "@/lib/ui-store";
import { BentoPanel } from "./bento-panel";

// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/dashboard-actions", () => ({
  saveDashboardPrefs: vi.fn(),
}));

const save = vi.mocked(saveDashboardPrefs);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

// De menor a mayor: móvil, columna intermedia (~672 px) y escritorio (~896 px).
const BREAKPOINTS = ["", "@2xl/main:", "@4xl/main:"] as const;
type Breakpoint = 0 | 1 | 2;

/** Valor efectivo de `grid-cols-N` / `col-span-N` en un punto de corte. */
function resolve(element: Element, utility: string, at: Breakpoint): number {
  const classes = element.className.split(/\s+/);
  let value = 1;
  for (const prefix of BREAKPOINTS.slice(0, at + 1)) {
    const hit = classes.find((c) => c.startsWith(`${prefix}${utility}`));
    if (hit) value = Number(hit.slice(prefix.length + utility.length));
  }
  return value;
}

const prefs: DashboardPrefs = {
  sections: [],
  widgets: [
    { id: "w-sm", type: "accountCard", size: "sm", accountId: "a1" },
    { id: "w-md", type: "currencyTotals", size: "md" },
    { id: "w-lg", type: "activityMap", size: "lg" },
  ],
  accountIds: null,
};

function renderPanel() {
  render(
    <UIProvider>
      <BentoPanel prefs={prefs}>
        <p>Pequeño</p>
        <p>Mediano</p>
        <p>Grande</p>
      </BentoPanel>
    </UIProvider>
  );
  const cells = ["Pequeño", "Mediano", "Grande"].map(
    (text) => screen.getByText(text).parentElement!
  );
  const grid = cells[0].parentElement!;
  return (at: Breakpoint) => ({
    columns: resolve(grid, "grid-cols-", at),
    spans: cells.map((cell) => resolve(cell, "col-span-", at)),
  });
}

describe("BentoPanel", () => {
  it("escritorio: 3 columnas y pequeño/mediano/grande ocupan 1/2/3", () => {
    expect(renderPanel()(2)).toEqual({ columns: 3, spans: [1, 2, 3] });
  });

  it("columna intermedia: 2 columnas, el grande no pasa de 2", () => {
    expect(renderPanel()(1)).toEqual({ columns: 2, spans: [1, 2, 2] });
  });

  it("móvil: una columna para todos", () => {
    expect(renderPanel()(0)).toEqual({ columns: 1, spans: [1, 1, 1] });
  });
});

// La celda es también el contenedor con nombre que mide cada gadget
// (`@…/widget:`): va en la propia celda, sin envoltorio entre ella y el gadget.
describe("BentoPanel: celda como contenedor", () => {
  it("cada celda es `@container/widget` y contiene directamente su gadget", () => {
    render(
      <UIProvider>
        <BentoPanel prefs={prefs}>
          <p>Pequeño</p>
          <p>Mediano</p>
          <p>Grande</p>
        </BentoPanel>
      </UIProvider>
    );
    for (const text of ["Pequeño", "Mediano", "Grande"]) {
      const cell = screen.getByText(text).parentElement!;
      expect(cell.className.split(/\s+/)).toContain("@container/widget");
    }
  });

  it("un gadget sin tamaño guardado usa el de su tipo, no «mediano»", () => {
    render(
      <UIProvider>
        <BentoPanel
          prefs={{
            ...prefs,
            widgets: [{ id: "w", type: "activityMap" }],
          }}
        >
          <p>Mapa</p>
        </BentoPanel>
      </UIProvider>
    );
    // activityMap es grande por defecto: 3 columnas en escritorio.
    expect(resolve(screen.getByText("Mapa").parentElement!, "col-span-", 2)).toBe(3);
  });
});

/** Muestra el aviso (toast) que el panel pide a la UI. */
function ToastProbe() {
  const { toast } = useUI();
  return <output>{toast}</output>;
}

function renderDraggable() {
  const { container } = render(
    <UIProvider>
      <BentoPanel prefs={prefs}>
        <p>Pequeño</p>
        <p>Mediano</p>
        <p>Grande</p>
      </BentoPanel>
      <ToastProbe />
    </UIProvider>
  );
  const cell = (text: string) => screen.getByText(text).parentElement!;
  const order = () =>
    [...cell("Pequeño").parentElement!.children].map(
      (node) => node.querySelector("p")!.textContent
    );
  /** Arrastra el primer gadget hasta el último y lo suelta. */
  const dragFirstToLast = () => {
    fireEvent.dragStart(cell("Pequeño"), { dataTransfer: {} });
    fireEvent.dragOver(cell("Grande"));
    fireEvent.dragEnd(cell("Pequeño"));
  };
  return { order, dragFirstToLast, toast: () => container.querySelector("output")! };
}

describe("BentoPanel: reordenar arrastrando", () => {
  it("guarda el orden nuevo con el resto de preferencias intacto", async () => {
    save.mockResolvedValue({ success: true, data: undefined });
    const { order, dragFirstToLast } = renderDraggable();

    dragFirstToLast();

    expect(order()).toEqual(["Mediano", "Grande", "Pequeño"]);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(save).toHaveBeenCalledWith({
      sections: prefs.sections,
      widgets: [prefs.widgets[1], prefs.widgets[2], prefs.widgets[0]],
      accountIds: prefs.accountIds,
    });
  });

  it("soltar sin haber movido nada no guarda", () => {
    const { order } = renderDraggable();
    const cell = screen.getByText("Pequeño").parentElement!;
    fireEvent.dragStart(cell, { dataTransfer: {} });
    fireEvent.dragEnd(cell);
    expect(order()).toEqual(["Pequeño", "Mediano", "Grande"]);
    expect(save).not.toHaveBeenCalled();
  });

  it("si el servidor lo rechaza vuelve al orden anterior y avisa", async () => {
    save.mockResolvedValue({ success: false, error: "No se pudo guardar" });
    const { order, dragFirstToLast, toast } = renderDraggable();

    dragFirstToLast();

    await waitFor(() =>
      expect(order()).toEqual(["Pequeño", "Mediano", "Grande"])
    );
    expect(toast()).toHaveTextContent("No se pudo guardar");
  });

  it("sin red (la action rechaza) también vuelve atrás, sin excepción suelta", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    save.mockRejectedValue(new TypeError("Failed to fetch"));
    const { order, dragFirstToLast, toast } = renderDraggable();

    dragFirstToLast();

    await waitFor(() =>
      expect(order()).toEqual(["Pequeño", "Mediano", "Grande"])
    );
    expect(toast()).toHaveTextContent(CONNECTION_ERROR);
  });
});
