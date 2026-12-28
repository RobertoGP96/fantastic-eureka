import { describe, expect, it } from "vitest";
import { mergeUpcoming } from "./upcoming";

type Installments = Parameters<typeof mergeUpcoming>[0];
type Invoices = NonNullable<Parameters<typeof mergeUpcoming>[1]>;

const CUP = { code: "CUP", decimalPlaces: 0 };
const day = (n: number) => new Date(2026, 11, n);

const installment = {
  id: "q1",
  dueAt: day(20),
  amountMinor: 500,
  plan: {
    id: "p1",
    kind: "PAY",
    description: "Internet",
    currency: CUP,
    debtId: null,
    contact: null,
    debt: null,
  },
} as unknown as Installments[number];

const invoice = (over: object) =>
  ({
    id: "f1",
    description: "Luz",
    direction: "PAYABLE",
    remainingMinor: 300,
    totalMinor: 900,
    currency: CUP,
    contactName: "Empresa",
    dueAt: day(10),
    ...over,
  }) as unknown as Invoices[number];

describe("mergeUpcoming", () => {
  it("mezcla cuotas y facturas por fecha y descarta las que no vencen", () => {
    const items = mergeUpcoming(
      [installment],
      [
        invoice({ id: "f2", dueAt: day(25), direction: "RECEIVABLE", contactName: null }),
        invoice({ id: "f3", dueAt: null }),
        invoice({}),
      ]
    );
    expect(items.map((item) => item.id)).toEqual(["f1", "q1", "f2"]);
    // Una factura pagada en parte anuncia lo que falta.
    expect(items[0]).toMatchObject({
      href: "/facturas/f1",
      subtitle: "Factura por pagar · Empresa",
      amountMinor: 300,
      kind: "PAY",
    });
    expect(items[2]).toMatchObject({
      subtitle: "Factura por cobrar",
      kind: "COLLECT",
    });
  });
});
