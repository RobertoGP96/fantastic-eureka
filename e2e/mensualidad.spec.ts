import { test, expect } from "./fixtures";
import {
  createCashAccount,
  saldoActual,
  selectOption,
  uniqueSuffix,
} from "./helpers";

// Flujo 5: mensualidad suelta «que pago» (sin deuda ni contacto). Se crea en
// el drawer con su primera cuota para hoy, se paga desde el formulario
// incrustado en la lista y el detalle lo cuenta: la cuota siguiente en
// «Próxima cuota» y la pagada en el historial, enlazada a su movimiento.
test("mensualidad que pago: alta, pago desde la lista y detalle con su historial", async ({
  page,
}) => {
  const account = await createCashAccount(page, "Pagos E2E", "5000");
  const accountUrl = page.url();
  const description = `Renta E2E ${uniqueSuffix()}`;

  // /mensualidades/nueva redirige al drawer «Nueva mensualidad» de la lista.
  // «Pago (yo pago)», sin contacto, frecuencia Mensual y primer vencimiento
  // hoy vienen por defecto.
  await page.goto("/mensualidades/nueva");
  await page.getByLabel("Descripción").fill(description);
  await page.getByLabel("Cuota", { exact: true }).fill("1200");
  await selectOption(page, "Moneda", "CUP");
  await page.getByRole("button", { name: "Crear mensualidad" }).click();
  // (?!nueva) — /mensualidades/nueva no debe hacer match; se espera el detalle.
  await page.waitForURL(/\/mensualidades\/(?!nueva)[^/]+$/);
  const planUrl = page.url();

  // Recién creada: la cuota de hoy está en «Próxima cuota» y aún no hay nada
  // pagado (el historial existe, vacío y sin enlaces).
  const proxima = page.locator("section", {
    has: page.getByRole("heading", { name: "Próxima cuota" }),
  });
  await expect(proxima).toContainText("1 200 CUP");
  await expect(proxima.getByText("Vence hoy")).toBeVisible();
  const historial = page.locator("section", {
    has: page.getByRole("heading", { name: "Historial de cuotas" }),
  });
  await expect(historial).toBeVisible();
  await expect(historial.getByRole("link")).toHaveCount(0);

  // La lista la trae con el formulario de pago incrustado (vence dentro de
  // la ventana de 7 días) y fuera del enlace de la fila. Sin cuenta
  // vinculada, el selector de cuenta está a la vista.
  await page.goto("/mensualidades");
  const plan = page.locator("article", { hasText: description });
  await expect(plan).toContainText("Sin contacto");
  await expect(plan).toContainText("Mensual");
  await expect(plan).toContainText("Vence hoy");
  await plan.getByRole("combobox").click();
  await page.getByRole("option", { name: account }).click();
  await plan.getByRole("button", { name: "Pagar" }).click();

  // Se generó la cuota del mes siguiente: ya no vence esta semana, así que
  // la fila deja de ofrecer el pago.
  await expect(plan).toContainText("1 saldada");
  await expect(plan).toContainText(/En \d+ días/);
  await expect(plan.getByText("Vence hoy")).toHaveCount(0);
  await expect(plan.getByRole("button", { name: "Pagar" })).toHaveCount(0);

  // El detalle: KPI con lo pagado de verdad, la cuota siguiente lista para
  // pagar y la de hoy en el historial.
  await plan.getByRole("link", { name: description }).click();
  await page.waitForURL(planUrl);
  await expect(
    page.getByText("Pagado", { exact: true }).locator("xpath=..")
  ).toContainText("1 200 CUP");
  await expect(proxima).toContainText("1 200 CUP");
  await expect(proxima.getByText(/En \d+ días/)).toBeVisible();
  await expect(proxima.getByRole("button", { name: "Pagar" })).toHaveCount(1);

  // «Omitir» no actúa con un solo toque: abre una confirmación (drawer) que
  // dice lo que va a pasar y se puede cancelar. Mientras está abierta no se
  // comprueba nada de la página: el diálogo modal la oculta a los roles.
  await proxima.getByRole("button", { name: "Omitir" }).click();
  const confirmacion = page.getByRole("dialog", {
    name: "¿Omitir esta cuota?",
  });
  await expect(confirmacion).toContainText("Queda sin pagar");
  await expect(
    confirmacion.getByRole("button", { name: "Omitir cuota" })
  ).toBeVisible();
  await confirmacion.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirmacion).toBeHidden();
  // Nada se omitió: la misma cuota sigue ahí con su único botón de pago.
  await expect(proxima.getByRole("button", { name: "Pagar" })).toHaveCount(1);
  await expect(proxima.getByText(/En \d+ días/)).toBeVisible();

  // La cuota pagada es UN enlace a su movimiento.
  const pagada = historial.getByRole("link");
  await expect(pagada).toHaveCount(1);
  await expect(pagada).toContainText("Cuota del");
  await expect(pagada).toContainText("Pagada el");
  await expect(pagada).toContainText("1 200 CUP");
  await pagada.click();
  await page.waitForURL(/\/movimientos\/[^/]+$/);

  // Y el dinero salió de la cuenta elegida.
  await page.goto(accountUrl);
  await expect(saldoActual(page)).toContainText("3 800 CUP");
});
