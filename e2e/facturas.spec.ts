import { test, expect } from "./fixtures";
import {
  createCashAccount,
  saldoActual,
  selectOption,
  uniqueSuffix,
} from "./helpers";

// Factura por pagar: se crea sin tocar el saldo, aparece en Inicio, se paga en
// dos partes con el saldo de una cuenta, y eliminar uno de esos movimientos
// la reabre.
test("factura por pagar: alta, pago en dos partes y reapertura al eliminar un movimiento", async ({
  page,
}) => {
  const account = await createCashAccount(page, "Pagos E2E", "5000");
  const accountUrl = page.url();
  const description = `Electricidad E2E ${uniqueSuffix()}`;
  const contact = `Empresa E2E ${uniqueSuffix()}`;

  await page.goto("/facturas#panel=nueva-factura");
  const form = page.getByRole("dialog", { name: "Nueva factura" });
  await form.getByLabel("Concepto").fill(description);
  await form.getByRole("button", { name: "Un solo monto" }).click();
  await form.getByLabel("Monto total").fill("3000");
  await selectOption(page, "Moneda", "CUP");
  const today = await form.getByLabel("Fecha de la factura").inputValue();
  await form.getByLabel("Vence el (opcional)").fill(today);
  await form.getByPlaceholder("Nombre del contacto").fill(contact);
  await form.getByLabel("Número (opcional)").fill("F-001");
  await form.getByRole("button", { name: "Crear factura" }).click();
  await page.waitForURL(/\/facturas\/[^/#]+$/);
  const invoiceUrl = page.url();
  await expect(
    page.getByText("Pagado 0 CUP de 3 000 CUP (0%)")
  ).toBeVisible();

  // Crear la factura no cambia el saldo de la cuenta.
  await page.goto(accountUrl);
  await expect(saldoActual(page)).toContainText("5 000");

  // Inicio la avisa entre los próximos vencimientos.
  await page.goto("/");
  const dueRow = page
    .locator("section", {
      has: page.getByRole("heading", { name: "Próximos vencimientos" }),
    })
    .getByRole("link", { name: description });
  await expect(dueRow).toContainText(`Factura por pagar · ${contact}`);
  await expect(dueRow).toContainText("3 000 CUP");
  await expect(dueRow).toContainText("Vence hoy");
  await dueRow.click();
  await page.waitForURL(invoiceUrl);

  // Primer pago: una parte.
  const pay = async (amount: string | null) => {
    await page.getByRole("button", { name: "Pagar factura" }).click();
    const dialog = page.getByRole("dialog", { name: "Pagar factura" });
    await selectOption(page, "Cuenta", `${account} · CUP`);
    if (amount) await dialog.getByLabel(/^Monto/).fill(amount);
    await dialog.getByRole("button", { name: "Registrar pago" }).click();
    await expect(dialog).toBeHidden();
  };
  await pay("1000");
  await expect(
    page.getByText("Pagado 1 000 CUP de 3 000 CUP (33%)")
  ).toBeVisible();
  await expect(page.getByText("Pagada en parte")).toBeVisible();

  // Segundo pago: el monto propuesto es justo lo que falta.
  await pay(null);
  await expect(
    page.getByText("Pagado 3 000 CUP de 3 000 CUP (100%)")
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Pagar factura" })).toHaveCount(
    0
  );
  await page.goto(accountUrl);
  await expect(saldoActual(page)).toContainText("2 000");

  // El movimiento enlaza a la factura; al eliminarlo, la factura se reabre.
  await page.goto(invoiceUrl);
  const payments = page.locator("section", {
    has: page.getByRole("heading", { name: "Pagos" }),
  });
  await payments.getByRole("link").filter({ hasText: "2 000 CUP" }).click();
  await page.waitForURL(/\/movimientos\/[^/]+$/);
  await expect(page.getByRole("link", { name: description })).toHaveAttribute(
    "href",
    new URL(invoiceUrl).pathname
  );
  await page.getByRole("button", { name: "Eliminar movimiento" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await page.waitForURL(/\/movimientos$/);

  await page.goto("/facturas");
  const row = page.getByRole("link", { name: description });
  await expect(row).toContainText(`N.º F-001 · ${contact}`);
  await expect(row).toContainText("2 000 CUP");
  await expect(row).toContainText("por pagar");
  await expect(row).toContainText("Pagado 1 000 CUP de 3 000 CUP (33%)");
});

// Los gastos de un evento van en una factura: la cuenta solo ve UNA operación
// con el total, enlazada a la factura, que es donde está el desglose.
test("factura con varios gastos: un solo movimiento con el total", async ({
  page,
}) => {
  const account = await createCashAccount(page, "Evento E2E", "5000");
  const accountUrl = page.url();
  const description = `Cumpleaños E2E ${uniqueSuffix()}`;

  await page.goto("/facturas#panel=nueva-factura");
  const form = page.getByRole("dialog", { name: "Nueva factura" });
  await form.getByLabel("Concepto").fill(description);
  await selectOption(page, "Moneda", "CUP");
  const expenses = [
    ["Bebidas", "1200"],
    ["Alimentación", "1500"],
    ["Transporte", "300"],
  ];
  for (const [index, [name, amount]] of expenses.entries()) {
    if (index > 0) {
      await form.getByRole("button", { name: "Añadir gasto" }).click();
    }
    await form.getByLabel(`Gasto ${index + 1}`, { exact: true }).fill(name);
    await form.getByLabel(`Monto del gasto ${index + 1}`).fill(amount);
  }
  await expect(form.getByText("3 000 CUP")).toBeVisible();

  // «Crear y pagar» encadena el pago, ya con el total propuesto.
  await form.getByRole("button", { name: "Crear y pagar" }).click();
  const payment = page.getByRole("dialog", { name: "Pagar factura" });
  await expect(payment.getByLabel(/^Monto/)).toHaveValue("3000");
  await selectOption(page, "Cuenta", `${account} · CUP`);
  await payment.getByRole("button", { name: "Registrar pago" }).click();
  await expect(payment).toBeHidden();
  await expect(page).toHaveURL(/\/facturas\/[^/#]+$/);
  const invoicePath = new URL(page.url()).pathname;

  const breakdown = page.locator("section", {
    has: page.getByRole("heading", { name: "Desglose" }),
  });
  await expect(breakdown.getByRole("listitem")).toContainText([
    "Bebidas1 200 CUP",
    "Alimentación1 500 CUP",
    "Transporte300 CUP",
  ]);
  await expect(breakdown).toContainText("Total · 3 gastos");

  // En la cuenta, una sola operación (más el saldo inicial) con el total.
  await page.goto(accountUrl);
  await expect(saldoActual(page)).toContainText("2 000");
  const movements = page
    .locator("section", {
      has: page.getByRole("heading", { name: "Movimientos recientes" }),
    })
    .getByRole("link");
  await expect(movements).toHaveCount(2);
  await expect(movements.first()).toContainText(`Factura · ${description}`);
  await expect(movements.first()).toContainText("3 000 CUP");
  await movements.first().click();
  await expect(
    page.getByRole("link", { name: description })
  ).toHaveAttribute("href", invoicePath);
  await expect(page.getByText("Factura · Por pagar · 3 gastos")).toBeVisible();
});
