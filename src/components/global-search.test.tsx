import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { SearchGroup } from "@/lib/search-core";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

import { GlobalSearch } from "./global-search";

const GROUPS: SearchGroup[] = [
  {
    key: "contacts",
    label: "Contactos",
    hasMore: false,
    hits: [
      {
        id: "k1",
        href: "/contactos/k1",
        title: "Juan Pérez",
        subtitle: "Contacto",
        visual: { type: "contact" },
      },
    ],
  },
  {
    key: "transactions",
    label: "Movimientos",
    hasMore: true,
    hits: [
      {
        id: "t1",
        href: "/movimientos/t1",
        title: "Comida",
        subtitle: "16 dic 2026 · Banco · Juan",
        amountText: "-50 CUP",
        visual: { type: "transaction", kind: "EXPENSE", amountMinor: -5000 },
      },
    ],
  },
];

const fetchMock = vi.fn();
const respond = (body: unknown) =>
  fetchMock.mockResolvedValue({ json: async () => body });

const field = () => screen.getByRole("combobox", { name: "Buscar en la app" });
const type = (value: string) =>
  fireEvent.change(field(), { target: { value } });
const activeText = () =>
  document.getElementById(field().getAttribute("aria-activedescendant")!)
    ?.textContent;

beforeEach(() => {
  mocks.push.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  // Radix mide el popover; jsdom no trae ResizeObserver.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  respond({ success: true, data: GROUPS });
});

// El setup del repo no limpia el DOM entre tests.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("GlobalSearch", () => {
  it("con una sola letra ni abre el popover ni pregunta al servidor", () => {
    render(<GlobalSearch />);
    fireEvent.focus(field());
    type("j");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("muestra los resultados agrupados en un popover, como enlaces", async () => {
    render(<GlobalSearch />);
    type("juan");
    const option = await screen.findByRole("option", { name: /Juan Pérez/ });
    expect(option).toHaveAttribute("href", "/contactos/k1");
    expect(screen.getByRole("dialog")).toContainElement(option);
    expect(screen.getByRole("group", { name: "Movimientos" })).toHaveTextContent(
      "más recientes"
    );
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ q: "juan" });
  });

  it("pinta facturas y comprobantes con el tono y el icono de sus listas", async () => {
    respond({
      success: true,
      data: [
        {
          key: "invoices",
          label: "Facturas",
          hasMore: false,
          hits: [
            {
              id: "f1",
              href: "/facturas/f1",
              title: "Techo",
              subtitle: "Por pagar",
              amountText: "4 000 CUP",
              visual: {
                type: "invoice",
                direction: "PAYABLE",
                status: "OPEN",
                overdue: true,
              },
            },
          ],
        },
        {
          key: "receipts",
          label: "Comprobantes",
          hasMore: false,
          hits: [
            {
              id: "r1",
              href: "/comprobantes/r1",
              title: "TR 123",
              subtitle: "16 dic 2026 · PDF",
              visual: { type: "receipt", fileType: "application/pdf" },
            },
          ],
        },
      ] satisfies SearchGroup[],
    });
    render(<GlobalSearch />);
    type("techo");
    const invoice = await screen.findByRole("option", { name: /Techo/ });
    expect(invoice).toHaveAttribute("href", "/facturas/f1");
    expect(invoice.querySelector(".text-danger")).not.toBeNull();
    const receipt = screen.getByRole("option", { name: /TR 123/ });
    expect(receipt).toHaveAttribute("href", "/comprobantes/r1");
    expect(receipt.querySelector(".lucide-file-text")).not.toBeNull();
  });

  it("teclear seguido hace UNA consulta, con el último texto", async () => {
    render(<GlobalSearch />);
    type("ju");
    type("jua");
    type("juan");
    await screen.findByRole("option", { name: /Juan Pérez/ });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("flechas y Enter abren la opción activa y vacían el campo", async () => {
    render(<GlobalSearch />);
    type("juan");
    await screen.findByRole("option", { name: /Juan Pérez/ });
    expect(activeText()).toContain("Juan Pérez");
    fireEvent.keyDown(field(), { key: "ArrowDown" });
    expect(activeText()).toContain("Comida");
    fireEvent.keyDown(field(), { key: "ArrowDown" }); // da la vuelta
    expect(activeText()).toContain("Juan Pérez");
    fireEvent.keyDown(field(), { key: "ArrowUp" });
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/movimientos/t1");
    expect(field()).toHaveValue("");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("Enter no abre un resultado de la búsqueda anterior", async () => {
    render(<GlobalSearch />);
    type("juan");
    await screen.findByRole("option", { name: /Juan Pérez/ });
    type("juana");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("las páginas salen sin esperar al servidor", () => {
    fetchMock.mockReturnValue(new Promise(() => {}));
    render(<GlobalSearch />);
    type("arqueo");
    expect(
      screen.getByRole("option", { name: "Conteo de efectivo" })
    ).toHaveAttribute("href", "/conteo");
    fireEvent.keyDown(field(), { key: "Enter" });
    expect(mocks.push).toHaveBeenCalledWith("/conteo");
  });

  it("Escape cierra primero y borra después", async () => {
    render(<GlobalSearch />);
    type("juan");
    await screen.findByRole("option", { name: /Juan Pérez/ });
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(field()).toHaveValue("juan");
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(field()).toHaveValue("");
  });

  it("avisa cuando no hay nada", async () => {
    respond({ success: true, data: [] });
    render(<GlobalSearch />);
    type("zzz");
    await screen.findByText("Nada coincide con «zzz».");
  });

  it("sin conexión lo dice y deja reintentar", async () => {
    fetchMock.mockRejectedValueOnce(new Error("sin red"));
    render(<GlobalSearch />);
    type("juan");
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /Juan Pérez/ })).toBeVisible()
    );
  });
});
