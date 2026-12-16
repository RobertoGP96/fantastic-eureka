// Tests del gestor de categorías: los tres estados de una fila (ver,
// renombrar, confirmar borrado) y que las acciones pasan por runAction.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  showToast: vi.fn(),
  createCategory: vi.fn(),
  deleteCategory: vi.fn(),
  renameCategory: vi.fn(),
  toggleCategory: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/category-actions", () => ({
  createCategory: mocks.createCategory,
  deleteCategory: mocks.deleteCategory,
  renameCategory: mocks.renameCategory,
  toggleCategory: mocks.toggleCategory,
}));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { CategoryManager, type CategoryItem } from "./category-manager";

const CATEGORIES: CategoryItem[] = [
  { id: "c1", name: "Alimentación", kind: "EXPENSE", active: true, usageCount: 3 },
  { id: "c2", name: "Compras", kind: "EXPENSE", active: true, usageCount: 0 },
  { id: "c3", name: "Ocio", kind: "EXPENSE", active: false, usageCount: 0 },
];

beforeAll(() => {
  // Radix (menú y popper) los usa y jsdom no los trae.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Abre el menú ⋮ de una categoría y pulsa una opción. */
const menu = (category: string, option: string) => {
  const trigger = screen.getByRole("button", {
    name: `Opciones de ${category}`,
  });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(screen.getByRole("menuitem", { name: option }));
};

describe("CategoryManager", () => {
  it("una oculta ofrece «Mostrar»; una visible, «Ocultar»", () => {
    render(<CategoryManager kind="EXPENSE" categories={CATEGORIES} />);
    const open = (category: string) => {
      const trigger = screen.getByRole("button", {
        name: `Opciones de ${category}`,
      });
      trigger.focus();
      fireEvent.keyDown(trigger, { key: "Enter" });
    };
    open("Ocio");
    expect(screen.getByRole("menuitem", { name: "Mostrar" })).toBeVisible();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    open("Compras");
    expect(screen.getByRole("menuitem", { name: "Ocultar" })).toBeVisible();
  });

  it("con movimientos no llega a pedir confirmación: sugiere ocultarla", () => {
    render(<CategoryManager kind="EXPENSE" categories={CATEGORIES} />);
    menu("Alimentación", "Eliminar");
    expect(mocks.showToast).toHaveBeenCalledWith(
      "Tiene movimientos asociados: ocúltala en su lugar"
    );
    expect(screen.queryByText(/¿Eliminar/)).toBeNull();
  });

  it("renombrar y confirmar el borrado no conviven", () => {
    render(<CategoryManager kind="EXPENSE" categories={CATEGORIES} />);
    menu("Compras", "Renombrar");
    expect(
      screen.getByLabelText("Nuevo nombre de la categoría")
    ).toHaveValue("Compras");

    menu("Ocio", "Eliminar");
    expect(screen.getByText("¿Eliminar «Ocio»?")).toBeInTheDocument();
    // Al pedir el borrado, la fila en edición vuelve a su estado normal.
    expect(screen.queryByLabelText("Nuevo nombre de la categoría")).toBeNull();
    expect(
      screen.getByRole("button", { name: "Opciones de Compras" })
    ).toBeInTheDocument();
  });

  it("los tres estados de una fila comparten el alto mínimo", () => {
    render(<CategoryManager kind="EXPENSE" categories={CATEGORIES} />);
    const rowOf = (element: HTMLElement) =>
      element.closest(".min-h-11")?.className.split(/\s+/) ?? [];

    const normal = rowOf(
      screen.getByRole("button", { name: "Opciones de Ocio" })
    );
    menu("Compras", "Renombrar");
    const editing = rowOf(screen.getByLabelText("Nuevo nombre de la categoría"));
    menu("Ocio", "Eliminar");
    const confirming = rowOf(screen.getByText("¿Eliminar «Ocio»?"));

    for (const row of [normal, editing, confirming]) {
      expect(row).toEqual(
        expect.arrayContaining(["min-h-11", "dense:min-h-9", "items-center"])
      );
    }
  });

  it("guardar el nombre pasa por runAction y sobrevive a un corte de red", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.renameCategory.mockRejectedValue(new Error("Failed to fetch"));
    render(<CategoryManager kind="EXPENSE" categories={CATEGORIES} />);
    menu("Compras", "Renombrar");

    const field = screen.getByLabelText("Nuevo nombre de la categoría");
    fireEvent.change(field, { target: { value: "Mercado" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(mocks.renameCategory).toHaveBeenCalledWith({
      id: "c2",
      name: "Mercado",
    });
    // Sigue en edición con lo escrito y el botón vuelve a estar disponible.
    expect(field).toHaveValue("Mercado");
    expect(screen.getByRole("button", { name: "Guardar" })).toBeEnabled();
  });

  it("sin categorías lo dice con el tipo de la pestaña", () => {
    render(<CategoryManager kind="INCOME" categories={[]} />);
    expect(screen.getByText("Sin categorías de ingreso")).toBeInTheDocument();
    expect(
      screen.getByLabelText("Nueva categoría de ingreso")
    ).toBeInTheDocument();
  });
});
