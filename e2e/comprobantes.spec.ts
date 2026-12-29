import { test, expect } from "./fixtures";
import {
  createCashAccount,
  saldoActual,
  selectOption,
  uniqueSuffix,
} from "./helpers";

// PNG de 1×1: el formulario lo reduce y lo convierte en el navegador.
const PHOTO = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64"
);

// Un comprobante con foto paga una factura SIN tocar cuentas, no se puede
// borrar mientras es la prueba de ese pago, y también respalda un movimiento.
test("comprobante: pagar una factura solo con él, verlo, protegerlo y vincularlo a un movimiento", async ({
  page,
}) => {
  await createCashAccount(page, "Recibos E2E", "5000");
  const accountUrl = page.url();
  const description = `Agua E2E ${uniqueSuffix()}`;
  const reference = `TR-${uniqueSuffix()}`;

  await page.goto("/facturas#panel=nueva-factura");
  const form = page.getByRole("dialog", { name: "Nueva factura" });
  await form.getByLabel("Concepto").fill(description);
  await form.getByRole("button", { name: "Un solo monto" }).click();
  await form.getByLabel("Monto total").fill("800");
  await selectOption(page, "Moneda", "CUP");
  await form.getByRole("button", { name: "Crear factura" }).click();
  await page.waitForURL(/\/facturas\/[^/#]+$/);
  const invoiceUrl = page.url();

  // Pago solo con comprobante, con foto y referencia.
  await page.getByRole("button", { name: "Pagar factura" }).click();
  const payment = page.getByRole("dialog", { name: "Pagar factura" });
  await payment.getByRole("button", { name: "Solo comprobante" }).click();
  await payment.locator('input[type="file"]').setInputFiles({
    name: "recibo.png",
    mimeType: "image/png",
    buffer: PHOTO,
  });
  await expect(
    payment.getByRole("button", { name: "Quitar el archivo" })
  ).toBeVisible();
  await payment.getByLabel("Número de referencia").fill(reference);
  await payment.getByRole("button", { name: "Registrar pago" }).click();
  await expect(payment).toBeHidden();
  await expect(
    page.getByText("Pagado 800 CUP de 800 CUP (100%)")
  ).toBeVisible();

  await expect(
    page
      .locator("section", {
        has: page.getByRole("heading", { name: "Comprobantes" }),
      })
      .getByRole("link", { name: reference })
  ).toBeVisible();

  // Ningún saldo cambia.
  await page.goto(accountUrl);
  await expect(saldoActual(page)).toContainText("5 000");

  // Del pago al comprobante: la foto se ve de verdad.
  await page.goto(invoiceUrl);
  const payments = page.locator("section", {
    has: page.getByRole("heading", { name: "Pagos" }),
  });
  await payments.getByRole("link").filter({ hasText: reference }).click();
  await page.waitForURL(/\/comprobantes\/[^/#]+$/);
  const receiptUrl = page.url();
  const photo = page.getByRole("img", { name: /Foto del comprobante/ });
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0);

  // El archivo exige sesión.
  const fileUrl = await photo.getAttribute("src");
  const anonymous = await page
    .context()
    .browser()!
    .newContext({ storageState: { cookies: [], origins: [] } });
  const denied = await anonymous.request.get(new URL(fileUrl!, page.url()).href);
  expect(denied.headers()["content-type"] ?? "").not.toContain("image/");
  await anonymous.close();

  // Es la única prueba del pago: no se deja eliminar.
  await page.getByRole("button", { name: "Eliminar comprobante" }).click();
  const confirm = page.getByRole("dialog");
  await confirm.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(confirm.getByText(/única prueba de un pago/)).toBeVisible();

  // El mismo comprobante respalda también un movimiento.
  await page.goto(accountUrl);
  await page
    .locator("section", {
      has: page.getByRole("heading", { name: "Movimientos recientes" }),
    })
    .getByRole("link")
    .first()
    .click();
  await page.waitForURL(/\/movimientos\/[^/]+$/);
  await page.getByRole("button", { name: "Adjuntar" }).click();
  const attach = page.getByRole("dialog", { name: "Adjuntar comprobante" });
  await attach.getByRole("button", { name: "Ya guardado" }).click();
  await attach.getByRole("combobox").click();
  await page.getByRole("option", { name: new RegExp(reference) }).click();
  await attach.getByRole("button", { name: "Adjuntar comprobante" }).click();
  await expect(attach).toBeHidden();
  await expect(page.getByRole("link", { name: reference })).toBeVisible();

  // Al quitar el pago la factura se reabre y el comprobante se conserva.
  await page.goto(invoiceUrl);
  await page.getByRole("button", { name: /^Quitar el pago del/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Quitar pago" })
    .click();
  await expect(page.getByText("Pagado 0 CUP de 800 CUP (0%)")).toBeVisible();

  await page.goto(receiptUrl);
  const links = page.locator("section", {
    has: page.getByRole("heading", { name: "Vinculado a" }),
  });
  await expect(links.getByRole("link")).toHaveCount(1);
  await page.getByRole("button", { name: "Eliminar comprobante" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Eliminar", exact: true })
    .click();
  await page.waitForURL(/\/comprobantes$/);
  await expect(page.getByRole("link", { name: reference })).toHaveCount(0);
});
