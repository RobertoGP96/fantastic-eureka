import { test, expect } from "@playwright/test";
import { createCashAccount, saldoActual, selectOption } from "./helpers";

// Flujo 2: registrar un gasto contra una cuenta con saldo y comprobar que el
// saldo derivado baja (5 000 − 1 250 = 3 750) en el detalle de la cuenta —
// adonde vuelve /registrar tras guardar — y en el dashboard.
test("registrar un gasto baja el saldo de la cuenta", async ({ page }) => {
  const name = await createCashAccount(page, "Gastos E2E", "5000");

  await page.goto("/registrar?tipo=gasto");
  await selectOption(page, "Cuenta", `${name} · CUP`);
  await page.getByLabel(/^Monto/).fill("1250");
  await selectOption(page, "Categoría (opcional)", "Alimentación");
  await page.getByRole("button", { name: "Guardar" }).click();

  // Tras guardar se vuelve al detalle de la cuenta afectada, no a Inicio.
  await page.waitForURL(/\/cuentas\/[^/]+$/);
  await expect(saldoActual(page)).toContainText("3 750 CUP");
  const movimientos = page.locator("section", {
    has: page.getByRole("heading", { name: "Movimientos recientes" }),
  });
  await expect(movimientos).toContainText("Alimentación");
  await expect(movimientos).toContainText("1 250 CUP");
  // Del más reciente al más antiguo: el gasto recién registrado va ARRIBA,
  // por encima del «Saldo inicial» con que se creó la cuenta.
  await expect(movimientos.getByRole("link")).toHaveText([
    /Alimentación/,
    /Saldo inicial/,
  ]);

  // El mismo orden en la lista de movimientos (acotada a esta cuenta).
  const accountId = new URL(page.url()).pathname.split("/").pop();
  await page.goto(`/movimientos?cuenta=${accountId}`);
  await expect(
    page.getByRole("link", { name: /Alimentación|Saldo inicial/ })
  ).toHaveText([/Alimentación/, /Saldo inicial/]);

  await page.goto("/");
  const card = page.getByRole("link", { name });
  await expect(card).toContainText("3 750 CUP");
});
