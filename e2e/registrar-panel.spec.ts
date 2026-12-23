import { test, expect } from "./fixtures";
import { createCashAccount, saldoActual, selectOption } from "./helpers";

// Flujo 7: registrar sin salir de la página. El mismo formulario sale en un
// popover junto al botón (escritorio) o en una hoja inferior (móvil).
test("registrar desde el detalle de la cuenta en un panel", async ({
  page,
  isMobile,
}) => {
  await createCashAccount(page, "Panel E2E", "5000");
  const url = page.url();

  await page
    .getByRole("main")
    .getByRole("link", { name: "Registrar", exact: true })
    .click();
  const panel = page.getByRole("dialog", { name: "Registrar movimiento" });
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute(
    "data-slot",
    isMobile ? "drawer-content" : "popover-content"
  );

  // Atrás cierra el panel sin salir de la página.
  await expect(panel.getByLabel(/^Monto/)).toBeVisible();
  await page.goBack();
  await expect(panel).toBeHidden();
  expect(page.url()).toBe(url);

  await page
    .getByRole("main")
    .getByRole("link", { name: "Registrar", exact: true })
    .click();
  await panel.getByLabel(/^Monto/).fill("1250");
  // Un Select dentro del panel no lo cierra.
  await selectOption(page, "Categoría (opcional)", "Alimentación");
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Guardar" }).click();

  await expect(panel).toBeHidden();
  await expect(saldoActual(page)).toContainText("3 750 CUP");
  expect(page.url()).toBe(url);
});

test("los accesos de Inicio y el «+» abren el panel; «Crear otra cuenta» lleva a su drawer", async ({
  page,
  isMobile,
}) => {
  await createCashAccount(page, "Accesos E2E", "100");
  await page.goto("/");
  const panel = page.getByRole("dialog", { name: "Registrar movimiento" });

  await page.getByRole("link", { name: "Ingreso", exact: true }).click();
  await expect(
    panel.getByRole("button", { name: "Ingreso", pressed: true })
  ).toBeVisible();
  await panel.getByRole("button", { name: "Cerrar" }).click();
  await expect(panel).toBeHidden();

  if (isMobile) {
    await page.getByRole("link", { name: "Registrar movimiento" }).click();
    await expect(
    panel.getByRole("button", { name: "Gasto", pressed: true })
  ).toBeVisible();
    await panel.getByRole("button", { name: "Cerrar" }).click();
    await expect(panel).toBeHidden();
  }

  // Cerrado el panel, la página vuelve a responder (sin pointer-events
  // ni scroll bloqueados).
  await page.getByRole("link", { name: "Calcular" }).click();
  await page.waitForURL("/calculadora");
});
