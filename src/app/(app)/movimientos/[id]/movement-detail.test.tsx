import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La vista importa tx-rows (server-only) y el botón de borrar, que es cliente
// y llama a server actions (Prisma): todo eso va mockeado.
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/lib/ui-store", () => ({
  useUI: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/actions/debt-actions", () => ({ deleteDebt: vi.fn() }));
vi.mock("@/app/actions/plan-actions", () => ({ deletePlan: vi.fn() }));
vi.mock("@/app/actions/transaction-actions", () => ({
  deleteTransaction: vi.fn(),
}));

import { MovementDetail, type MovementDetailData } from "./movement-detail";

// DeleteEntityButton confirma en un drawer (vaul), que consulta el ancho de
// la ventana.
beforeEach(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }))
  );
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const CUP = { code: "CUP", decimalPlaces: 0 };
const USD = { code: "USD", decimalPlaces: 2 };

const contact = { id: "c1", name: "Ana Pérez" };
const debt = {
  id: "d1",
  description: "Préstamo moto",
  direction: "RECEIVABLE",
  status: "OPEN",
  contact,
};

function movement(
  overrides: Partial<MovementDetailData> = {}
): MovementDetailData {
  return {
    id: "t1",
    kind: "EXPENSE",
    amountMinor: 1250,
    counterAmountMinor: null,
    rateScaled: null,
    note: null,
    occurredAt: new Date(2026, 11, 14, 18, 30),
    createdAt: new Date(2026, 11, 14, 18, 31),
    accountId: "a1",
    account: { id: "a1", name: "Caja principal", type: "CASH", archived: false },
    counterAccount: null,
    currency: CUP,
    counterCurrency: null,
    category: { name: "Alimentación" },
    cashCount: null,
    debtPayment: null,
    invoicePayment: null,
    installment: null,
    denominationLines: [],
    ...overrides,
  };
}

const heading = () => screen.getByRole("heading", { level: 1 });

describe("MovementDetail · cabecera", () => {
  it("el <h1> es el título del movimiento, el mismo que en los listados", () => {
    render(<MovementDetail tx={movement()} />);
    expect(heading()).toHaveTextContent("Alimentación");
    expect(screen.queryByText("Detalle del movimiento")).toBeNull();
    expect(screen.getByText(/^Gasto · 14 dic\.? 2026$/)).toBeInTheDocument();
  });

  it("sin categoría el título es el tipo y el subtítulo no lo repite", () => {
    render(<MovementDetail tx={movement({ category: null })} />);
    expect(heading()).toHaveTextContent("Gasto");
    expect(screen.getByText(/^14 dic\.? 2026$/)).toBeInTheDocument();
    expect(screen.queryByText(/Gasto ·/)).toBeNull();
  });

  it("una transferencia se titula «Hacia» su cuenta de destino", () => {
    render(
      <MovementDetail
        tx={movement({
          kind: "TRANSFER",
          category: null,
          counterAmountMinor: 1250,
          counterAccount: { id: "a2", name: "Banco", currency: CUP },
        })}
      />
    );
    expect(heading()).toHaveTextContent("Hacia Banco");
  });

  it("ofrece «Editar» salvo en los ajustes", () => {
    const { rerender } = render(<MovementDetail tx={movement()} />);
    expect(screen.getByRole("link", { name: "Editar" })).toHaveAttribute(
      "href",
      "/movimientos/t1/editar"
    );

    rerender(
      <MovementDetail
        tx={movement({ kind: "ADJUSTMENT", category: null, note: "Saldo inicial" })}
      />
    );
    expect(screen.queryByRole("link", { name: "Editar" })).toBeNull();
  });
});

describe("MovementDetail · cifra y datos", () => {
  it("el monto es la cifra de arriba y no se repite en las filas", () => {
    render(<MovementDetail tx={movement()} />);
    // Rótulo + valor en la tarjeta KPI…
    const label = screen.getByText("Gasto", { selector: "div" });
    expect(label.parentElement).toHaveTextContent("-1 250 CUP");
    // …y ninguna fila «Monto» debajo.
    expect(screen.queryByText("Monto")).toBeNull();
    expect(screen.queryByText("Monto enviado")).toBeNull();
    expect(screen.getAllByText(/1 250/)).toHaveLength(1);
  });

  it("un ingreso va con «+» y en verde, como en los listados", () => {
    render(
      <MovementDetail tx={movement({ kind: "INCOME", amountMinor: 4750 })} />
    );
    const value = screen.getByText(/\+4 750/);
    expect(value.className).toContain("text-ok");
  });

  it("transferencia en la misma moneda: lo recibido es el mismo monto y no se lista", () => {
    render(
      <MovementDetail
        tx={movement({
          kind: "TRANSFER",
          category: null,
          counterAmountMinor: 1250,
          counterAccount: { id: "a2", name: "Banco", currency: CUP },
          counterCurrency: CUP,
        })}
      />
    );
    expect(screen.queryByText("Monto recibido")).toBeNull();
    expect(screen.getByText("Cuenta de origen")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Banco" })).toHaveAttribute(
      "href",
      "/cuentas/a2"
    );
  });

  it("transferencia entre monedas: detalla lo recibido en la moneda de destino", () => {
    render(
      <MovementDetail
        tx={movement({
          kind: "TRANSFER",
          category: null,
          amountMinor: 40_000,
          counterAmountMinor: 10_000,
          rateScaled: 25,
          counterAccount: { id: "a2", name: "Ahorros", currency: USD },
          // Transferencia antigua: counterCurrencyId quedó en null.
          counterCurrency: null,
        })}
      />
    );
    const row = screen.getByText("Monto recibido").parentElement!;
    expect(row).toHaveTextContent("100 USD");
    expect(screen.getByText("Tasa aplicada").parentElement).toHaveTextContent(
      "1 CUP = 0.0025 USD"
    );
  });

  it("gasto en otra moneda: muestra el monto original y la tasa", () => {
    render(
      <MovementDetail
        tx={movement({
          counterAmountMinor: 500,
          counterCurrency: USD,
          rateScaled: 2500,
        })}
      />
    );
    expect(screen.getByText("Monto original").parentElement).toHaveTextContent(
      "5 USD"
    );
    expect(screen.getByText("Tasa aplicada")).toBeInTheDocument();
  });

  it("la nota se muestra, salvo cuando ya hace de título", () => {
    const { rerender } = render(
      <MovementDetail tx={movement({ note: "Compra de la semana" })} />
    );
    expect(screen.getByText("Nota")).toBeInTheDocument();
    expect(screen.getByText("Compra de la semana")).toBeInTheDocument();

    rerender(
      <MovementDetail
        tx={movement({ kind: "ADJUSTMENT", category: null, note: "Saldo inicial" })}
      />
    );
    expect(heading()).toHaveTextContent("Saldo inicial");
    expect(screen.queryByText("Nota")).toBeNull();
  });

  it("«Registrado el» solo aparece si se anotó otro día", () => {
    const { rerender } = render(<MovementDetail tx={movement()} />);
    expect(screen.queryByText("Registrado el")).toBeNull();

    rerender(
      <MovementDetail
        tx={movement({ createdAt: new Date(2026, 11, 16, 9, 0) })}
      />
    );
    expect(screen.getByText("Registrado el")).toBeInTheDocument();
  });
});

describe("MovementDetail · vinculado a", () => {
  const installment = {
    plan: {
      id: "p1",
      description: "Cuotas de la moto",
      kind: "COLLECT",
      frequency: "MONTHLY",
      active: true,
      contact: null,
      debt,
    },
  };

  it("sin vínculo no pinta la tarjeta", () => {
    render(<MovementDetail tx={movement()} />);
    expect(screen.queryByText("Vinculado a")).toBeNull();
  });

  it("cuota de una mensualidad con deuda: enlaza la deuda, la mensualidad y el contacto", () => {
    render(
      <MovementDetail
        tx={movement({ kind: "INCOME", debtPayment: { debt }, installment })}
      />
    );
    const card = screen.getByText("Vinculado a").parentElement!;
    const links = within(card).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/deudas/d1",
      "/mensualidades/p1",
      "/contactos/c1",
    ]);
    expect(links[0]).toHaveTextContent("Préstamo moto");
    expect(links[0]).toHaveTextContent("Deuda · Por cobrar");
    // «Mensualidad», no «Plan de cuotas».
    // El sentido va en texto: el color de la tesela no basta.
    expect(links[1]).toHaveTextContent("Mensualidad · Cobro · Mensual");
    expect(screen.queryByText(/Plan de cuotas/)).toBeNull();
    expect(links[2]).toHaveTextContent("Ana Pérez");
  });

  it("mensualidad suelta con contacto propio: sin fila de deuda", () => {
    render(
      <MovementDetail
        tx={movement({
          installment: {
            plan: {
              ...installment.plan,
              kind: "PAY",
              debt: null,
              contact: { id: "c9", name: "Casero" },
            },
          },
        })}
      />
    );
    const card = screen.getByText("Vinculado a").parentElement!;
    expect(
      within(card)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(["/mensualidades/p1", "/contactos/c9"]);
  });

  it("abono directo a una deuda: deuda y contacto", () => {
    render(<MovementDetail tx={movement({ debtPayment: { debt } })} />);
    const card = screen.getByText("Vinculado a").parentElement!;
    expect(
      within(card)
        .getAllByRole("link")
        .map((link) => link.getAttribute("href"))
    ).toEqual(["/deudas/d1", "/contactos/c1"]);
  });
});

describe("MovementDetail · ajustes", () => {
  const adjustment = movement({
    kind: "ADJUSTMENT",
    category: null,
    amountMinor: -350,
    note: "Ajuste por arqueo",
  });

  it("ajuste de un arqueo: explica por qué no se edita ni se elimina", () => {
    render(
      <MovementDetail tx={{ ...adjustment, cashCount: { id: "cc1" } }} />
    );
    expect(screen.getByText("Ajuste de un arqueo")).toBeInTheDocument();
    expect(
      screen.getByText(/no se puede editar ni\s+eliminar/)
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hacer arqueo" })).toHaveAttribute(
      "href",
      "/conteo/a1"
    );
    expect(screen.queryByRole("button", { name: /Eliminar/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Editar" })).toBeNull();
  });

  it("si la cuenta ya no admite arqueos, no ofrece hacer otro", () => {
    render(
      <MovementDetail
        tx={{
          ...adjustment,
          cashCount: { id: "cc1" },
          account: { ...adjustment.account, archived: true },
        }}
      />
    );
    expect(screen.getByText("Ajuste de un arqueo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Hacer arqueo" })).toBeNull();
  });

  it("otro ajuste (saldo inicial): se puede eliminar y avisa de que no se edita", () => {
    render(<MovementDetail tx={adjustment} />);
    expect(screen.queryByText("Ajuste de un arqueo")).toBeNull();
    expect(screen.getByText(/Los ajustes no se editan/)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Eliminar movimiento" })
    ).toBeInTheDocument();
  });

  it("un movimiento normal se elimina sin aviso de ajustes", () => {
    render(<MovementDetail tx={movement()} />);
    expect(screen.queryByText(/Los ajustes no se editan/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Eliminar movimiento" })
    ).toBeInTheDocument();
  });
});

describe("MovementDetail · desglose", () => {
  it("lista el desglose por lado, de mayor a menor valor", () => {
    render(
      <MovementDetail
        tx={movement({
          denominationLines: [
            {
              id: "l2",
              quantity: 1,
              denomination: { valueMinor: 250, kind: "BILL" },
              account: { id: "a1", name: "Caja principal" },
            },
            {
              id: "l1",
              quantity: 1,
              denomination: { valueMinor: 1000, kind: "BILL" },
              account: { id: "a1", name: "Caja principal" },
            },
          ],
        })}
      />
    );
    const section = screen
      .getByRole("heading", { name: "Desglose de denominaciones" })
      .closest("section")!;
    expect(section).toHaveTextContent("Sale de «Caja principal»");
    const text = section.textContent ?? "";
    expect(text.indexOf("1 000 CUP")).toBeLessThan(text.indexOf("250 CUP"));
  });

  it("el pago de una factura enlaza a ella y a su contacto, y pinta sus comprobantes", () => {
    render(
      <MovementDetail
        tx={movement({
          invoicePayment: {
            invoice: {
              id: "f1",
              description: "Factura de la luz",
              _count: { items: 4 },
              direction: "PAYABLE",
              status: "OPEN",
              contact,
            },
          },
        })}
        receipts={<p>Sus comprobantes</p>}
      />
    );
    expect(
      screen.getByRole("link", { name: /Factura de la luz/ })
    ).toHaveAttribute("href", "/facturas/f1");
    // Dice que agrupa varios gastos; cuáles son se ve en la factura.
    expect(screen.getByText("Factura · Por pagar · 4 gastos")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Ana Pérez/ })).toHaveAttribute(
      "href",
      "/contactos/c1"
    );
    expect(screen.getByText("Sus comprobantes")).toBeInTheDocument();
  });
});
