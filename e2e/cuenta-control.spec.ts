import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { saldoActual, selectOption, uniqueSuffix } from "./helpers";

/** Tarjeta KPI (rótulo + cifra) de Inicio o /cuentas. */
const kpi = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("xpath=..");

// Una cuenta de control lleva su saldo, pero ni su saldo inicial ni sus
// ingresos entran en los totales generales; al desmarcarla, sí.
test("una cuenta de control no suma en los totales generales", async ({
  page,
}) => {
  const name = `Control E2E ${uniqueSuffix()}`;

  await page.goto("/");
  const totalAntes = await kpi(page, "Saldo total").innerText();
  const ingresosAntes = await kpi(page, "Ingresos del mes").innerText();
  const cifra = (texto: string) => texto.split("\n").slice(0, 2).join(" ");

  await page.goto("/cuentas/nueva");
  await page.getByLabel("Nombre").fill(name);
  await selectOption(page, "Moneda", "CUP · Peso cubano");
  await page.getByLabel("Saldo inicial (opcional)").fill("7000");
  await page.getByRole("checkbox", { name: "Cuenta de control" }).check();
  await page.getByRole("button", { name: "Crear cuenta" }).click();
  await page.waitForURL(/\/cuentas\/(?!nueva)[^/]+$/);
  const accountUrl = page.url();
  const accountId = new URL(accountUrl).pathname.split("/").pop();

  await page.goto("/registrar?tipo=ingreso");
  await selectOption(page, "Cuenta", `${name} · CUP`);
  await page.getByLabel(/^Monto/).fill("333");
  await page.getByRole("button", { name: "Guardar" }).click();
  await page.waitForURL(/\/cuentas\/[^/]+$/);
  await expect(saldoActual(page)).toContainText("7 333 CUP");

  // Inicio: mismas cifras que antes de crearla.
  await page.goto("/");
  await expect(page.getByRole("link", { name })).toContainText("De control");
  expect(cifra(await kpi(page, "Saldo total").innerText())).toBe(
    cifra(totalAntes)
  );
  expect(cifra(await kpi(page, "Ingresos del mes").innerText())).toBe(
    cifra(ingresosAntes)
  );

  // /movimientos: la lista la trae y avisa; filtrando por ella, sí suma.
  await page.goto("/movimientos");
  await expect(page.getByText(/no suman en los totales/)).toBeVisible();
  await page.goto(`/movimientos?cuenta=${accountId}`);
  await expect(kpi(page, "Ingresos").first()).toContainText("333");
  await expect(page.getByText(/no suman en los totales/)).toHaveCount(0);

  // Al desmarcarla vuelve a contar.
  await page.goto(accountUrl);
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByRole("checkbox", { name: "Cuenta de control" }).uncheck();
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText(/no suma en tus totales/)).toHaveCount(0);
  await page.goto("/");
  await expect(page.getByRole("link", { name })).not.toContainText("De control");
  expect(cifra(await kpi(page, "Ingresos del mes").innerText())).not.toBe(
    cifra(ingresosAntes)
  );
});
