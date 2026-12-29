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
