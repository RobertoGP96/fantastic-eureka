import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TxList,
  txDateLabel,
  txKindIcon,
  txTone,
  type TxRow,
} from "./tx-list";

// «Hoy» fijo: la fila omite el año solo cuando es el año en curso.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 16, 9, 0));
});

// El setup del repo no limpia el DOM entre tests: sin esto se acumulan renders.
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const CUP = { code: "CUP", decimalPlaces: 0 };

function row(overrides: Partial<TxRow> = {}): TxRow {
  return {
    id: "t1",
    kind: "EXPENSE",
    title: "Alimentación",
    subtitle: "Caja principal · Compra de la semana",
    occurredAt: new Date(2026, 11, 14, 18, 30),
    amountMinor: -1250,
    currency: CUP,
    ...overrides,
  };
}

function classes(element: Element): string[] {
  return (element.getAttribute("class") ?? "").split(/\s+/);
}

describe("txDateLabel", () => {
  const now = new Date(2026, 11, 16, 9, 0);

  it("omite el año cuando es el año en curso", () => {
    const label = txDateLabel(new Date(2026, 10, 5, 12, 0), now);
    expect(label).toMatch(/^05 nov\.?$/);
    expect(label).not.toContain("2026");
  });

  it("lleva el año cuando el movimiento es de otro año", () => {
    expect(txDateLabel(new Date(2025, 10, 5, 12, 0), now)).toMatch(
      /^05 nov\.? 2025$/
    );
  });

  it("compara años en fecha local, no en UTC", () => {
    // 31 dic 2025 a las 23:30 locales sigue siendo 2025 aunque en UTC ya
    // pueda ser 1 ene 2026.
    expect(txDateLabel(new Date(2025, 11, 31, 23, 30), now)).toContain("2025");
  });
});

describe("txTone / txKindIcon", () => {
  it("ingreso en verde, gasto en rojo, transferencia y ajuste neutros", () => {
    expect(txTone("INCOME", 500)).toBe("ok");
    expect(txTone("EXPENSE", -500)).toBe("danger");
    expect(txTone("TRANSFER", -500)).toBe("neutral");
    expect(txTone("TRANSFER", 500)).toBe("neutral");
    expect(txTone("ADJUSTMENT", 500)).toBe("neutral");
  });

  it("cada tipo tiene su icono y uno desconocido cae al de transferencia", () => {
    const icons = ["INCOME", "EXPENSE", "TRANSFER", "ADJUSTMENT"].map(
      txKindIcon
    );
    expect(new Set(icons).size).toBe(4);
    expect(txKindIcon("OTRO")).toBe(txKindIcon("TRANSFER"));
  });
});

describe("TxList", () => {
  it("sin filas no pinta nada", () => {
    const { container } = render(<TxList rows={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  // Contrato de e2e/registrar-gasto.spec.ts: la sección de movimientos
  // contiene SOLO un enlace por fila, con todo su texto dentro.
  it("cada fila es UN enlace al detalle con todo su texto", () => {
    render(
      <TxList
        rows={[
          row(),
          row({
            id: "t2",
            kind: "ADJUSTMENT",
            title: "Saldo inicial",
            subtitle: "",
            amountMinor: 5000,
          }),
        ]}
      />
    );
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);

    expect(links[0]).toHaveAttribute("href", "/movimientos/t1");
    expect(links[0]).toHaveTextContent("Alimentación");
    expect(links[0]).toHaveTextContent("Caja principal · Compra de la semana");
    expect(links[0]).toHaveTextContent("-1 250 CUP");

    expect(links[1]).toHaveAttribute("href", "/movimientos/t2");
    expect(links[1]).toHaveTextContent("Saldo inicial");
    expect(links[1]).toHaveTextContent("+5 000 CUP");
  });

  it("respeta el orden recibido (el más reciente primero): no reordena", () => {
    // A propósito NO van en orden cronológico: la lista no debe ordenarlas.
    const rows = [
      row({ id: "b", title: "Segundo", occurredAt: new Date(2026, 5, 1) }),
      row({ id: "c", title: "Tercero", occurredAt: new Date(2026, 11, 1) }),
      row({ id: "a", title: "Primero", occurredAt: new Date(2026, 0, 1) }),
    ];
    render(<TxList rows={rows} />);
    expect(
      screen.getAllByRole("link").map((link) => link.getAttribute("href"))
    ).toEqual(["/movimientos/b", "/movimientos/c", "/movimientos/a"]);
  });

  it("la fecha abre el subtítulo en su propio hueco, fuera de lo que se trunca", () => {
    render(<TxList rows={[row()]} />);
    const link = screen.getByRole("link");
    const time = link.querySelector("time");
    expect(time).not.toBeNull();
    expect(time!).toHaveTextContent(/^14 dic\.?$/);
    expect(time!).toHaveAttribute(
      "datetime",
      new Date(2026, 11, 14, 18, 30).toISOString()
    );
    // No se encoge ni se corta: lo que lleva `truncate` es el hermano.
    expect(classes(time!)).toContain("flex-none");
    expect(classes(time!)).not.toContain("truncate");

    const rest = time!.nextElementSibling;
    expect(rest).not.toBeNull();
    expect(classes(rest!)).toContain("truncate");
    expect(rest!).toHaveTextContent("· Caja principal · Compra de la semana");
    // Una sola fecha por fila (un nodo por contenido).
    expect(link.querySelectorAll("time")).toHaveLength(1);
    // La fecha va ANTES del resto del subtítulo.
    expect(link).toHaveTextContent(/14 dic\.? · Caja principal/);
  });

  it("sin subtítulo la línea es solo la fecha, sin separador suelto", () => {
    render(<TxList rows={[row({ subtitle: "" })]} />);
    const time = screen.getByRole("link").querySelector("time")!;
    expect(time.nextElementSibling).toBeNull();
    expect(time.parentElement).toHaveTextContent(/^14 dic\.?$/);
  });

  it("muestra el año solo en los movimientos de otro año", () => {
    render(
      <TxList
        rows={[
          row({ id: "este", occurredAt: new Date(2026, 2, 9) }),
          row({ id: "otro", occurredAt: new Date(2025, 2, 9) }),
        ]}
      />
    );
    const [thisYear, lastYear] = screen
      .getAllByRole("link")
      .map((link) => link.querySelector("time")!);
    expect(thisYear).toHaveTextContent(/^09 mar\.?$/);
    expect(lastYear).toHaveTextContent(/^09 mar\.? 2025$/);
  });

  it("los enlaces llevan un foco visible hacia dentro de la tarjeta", () => {
    render(<TxList rows={[row()]} />);
    expect(classes(screen.getByRole("link"))).toEqual(
      expect.arrayContaining([
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
        "focus-visible:ring-inset",
      ])
    );
  });

  it("los ingresos van en verde y con signo; los gastos, en tinta normal", () => {
    render(
      <TxList
        rows={[
          row({ id: "in", kind: "INCOME", amountMinor: 4750 }),
          row({ id: "out", kind: "EXPENSE", amountMinor: -1250 }),
        ]}
      />
    );
    const income = screen.getByText("+4 750 CUP");
    const expense = screen.getByText("-1 250 CUP");
    expect(classes(income)).toContain("text-ok");
    expect(classes(expense)).toContain("text-heading");
    // El monto nunca se parte ni se encoge.
    expect(classes(income)).toEqual(
      expect.arrayContaining(["whitespace-nowrap", "flex-none"])
    );
  });

  // Vista pública /compartir/[token]: sin sesión no hay detalle que abrir.
  it("readOnly pinta las mismas filas sin ningún enlace", () => {
    const { container } = render(
      <TxList rows={[row(), row({ id: "t2", title: "Salario" })]} readOnly />
    );
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.querySelector("a")).toBeNull();
    expect(screen.getByText("Alimentación")).toBeInTheDocument();
    expect(screen.getByText("Salario")).toBeInTheDocument();
    expect(container.querySelectorAll("time")).toHaveLength(2);
  });

  it("con marco es una tarjeta; `bare` va sin marco ni relleno lateral", () => {
    const { container, rerender } = render(<TxList rows={[row()]} />);
    const framed = container.firstElementChild!;
    expect(classes(framed)).toEqual(
      expect.arrayContaining([
        "divide-y",
        "overflow-hidden",
        "border",
        "bg-card",
      ])
    );
    expect(classes(within(framed as HTMLElement).getByRole("link"))).toContain(
      "px-4"
    );

    rerender(<TxList rows={[row()]} bare />);
    const bare = container.firstElementChild!;
    expect(classes(bare)).toContain("divide-y");
    expect(classes(bare)).not.toContain("border");
    const link = within(bare as HTMLElement).getByRole("link");
    expect(classes(link)).toContain("py-2.5");
    expect(classes(link)).not.toContain("px-4");
    // Sin marco, el anillo de foco lleva sus propias esquinas.
    expect(classes(link)).toContain("focus-visible:rounded-lg");
  });
});
