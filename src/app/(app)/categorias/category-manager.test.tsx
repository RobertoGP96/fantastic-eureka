// Tests de una columna de categorías: opciones del menú ⋮, aviso al intentar
// borrar una con movimientos y bloqueo mientras un cambio está en vuelo.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  deleteCategory: vi.fn(),
  toggleCategory: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: mocks.showToast }),
}));
// Las server actions importan Prisma (server-only): siempre mockeadas aquí.
vi.mock("@/app/actions/category-actions", () => ({
  deleteCategory: mocks.deleteCategory,
  toggleCategory: mocks.toggleCategory,
}));
// Los drawers reales (vaul + matchMedia) y el formulario no aportan nada
// aquí: basta con saber cuál se abre.
vi.mock("@/components/form-drawer", () => ({
  FormDrawer: ({ open, title }: { open: boolean; title: string }) =>
    open ? <div role="dialog" aria-label={title} /> : null,
}));
vi.mock("@/components/confirm-drawer", () => ({
  ConfirmDrawer: ({
    open,
    title,
    onConfirm,
  }: {
    open: boolean;
    title: string;
    onConfirm: () => Promise<unknown>;
  }) =>
    open ? (
      <div role="dialog" aria-label={title}>
        <button type="button" onClick={() => void onConfirm()}>
          Eliminar
        </button>
      </div>
    ) : null,
}));
vi.mock("@/components/category-form", () => ({ CategoryForm: () => null }));

import { CONNECTION_ERROR } from "@/lib/run-action";
import { createRouterDouble } from "@/test/router-double";
import { CategoryManager, type CategoryItem } from "./category-manager";

const CATEGORIES: CategoryItem[] = [
  { id: "c1", name: "Alimentación", kind: "EXPENSE", active: true, usageCount: 3 },
  { id: "c2", name: "Compras", kind: "EXPENSE", active: true, usageCount: 0 },
  { id: "c3", name: "Ocio", kind: "EXPENSE", active: false, usageCount: 0 },
];

const renderManager = () =>
  render(
    <CategoryManager kind="EXPENSE" title="Gastos" categories={CATEGORIES} />
  );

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

const trigger = (category: string) =>
  screen.getByRole("button", { name: `Opciones de ${category}` });

/** Abre el menú ⋮ de una categoría (con teclado: jsdom no trae PointerEvent). */
const openMenu = (category: string) => {
  trigger(category).focus();
  fireEvent.keyDown(trigger(category), { key: "Enter" });
};

/** Abre el menú ⋮ de una categoría y pulsa una opción. */
const menu = (category: string, option: string) => {
  openMenu(category);
  fireEvent.click(screen.getByRole("menuitem", { name: option }));
};

describe("CategoryManager", () => {
  it("una oculta ofrece «Mostrar»; una visible, «Ocultar»", () => {
    renderManager();
    openMenu("Ocio");
    expect(screen.getByRole("menuitem", { name: "Mostrar" })).toBeVisible();
    expect(screen.queryByRole("menuitem", { name: "Ocultar" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });

    openMenu("Compras");
    expect(screen.getByRole("menuitem", { name: "Ocultar" })).toBeVisible();
  });

  it("con movimientos no llega a pedir confirmación: avisa y propone ocultar", () => {
    renderManager();
    menu("Alimentación", "Eliminar");

    expect(mocks.showToast).toHaveBeenCalledWith(
      "Tiene movimientos asociados; ocúltala en su lugar"
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(mocks.deleteCategory).not.toHaveBeenCalled();
  });

  it("sin movimientos confirma en un drawer y solo entonces elimina", async () => {
    mocks.deleteCategory.mockResolvedValue({ success: true, data: undefined });
    renderManager();
    menu("Compras", "Eliminar");

    expect(
      screen.getByRole("dialog", { name: "¿Eliminar «Compras»?" })
    ).toBeInTheDocument();
    expect(mocks.deleteCategory).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Categoría eliminada")
    );
    expect(mocks.deleteCategory).toHaveBeenCalledWith("c2");
  });

  it("mientras «Ocultar» está en vuelo no admite un segundo cambio", async () => {
    let resolve: (value: unknown) => void = () => {};
    mocks.toggleCategory.mockReturnValue(
      new Promise((done) => {
        resolve = done;
      })
    );
    const router = createRouterDouble();
    mocks.refresh.mockImplementation(router.refresh);
    render(
      <router.Page>
        {() => (
          <CategoryManager
            kind="EXPENSE"
            title="Gastos"
            categories={CATEGORIES}
          />
        )}
      </router.Page>
    );
    menu("Compras", "Ocultar");

    await waitFor(() => expect(trigger("Compras")).toBeDisabled());
    expect(trigger("Ocio")).toBeDisabled();
    expect(mocks.toggleCategory).toHaveBeenCalledTimes(1);

    // La action vuelve, pero hasta que la página refrescada esté pintada la
    // fila sigue diciendo «Ocultar»: el bloqueo se mantiene.
    resolve({ success: true, data: { id: "c2", active: false } });
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith("Categoría oculta")
    );
    await waitFor(() => expect(router.isPending()).toBe(true));
    expect(trigger("Compras")).toBeDisabled();

    await router.settle({ changed: false });
    await waitFor(() => expect(trigger("Compras")).toBeEnabled());
  });

  it("sin red avisa del fallo de conexión y suelta el bloqueo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.toggleCategory.mockRejectedValue(new Error("Failed to fetch"));
    renderManager();
    menu("Ocio", "Mostrar");

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(CONNECTION_ERROR)
    );
    expect(trigger("Ocio")).toBeEnabled();
  });
});
