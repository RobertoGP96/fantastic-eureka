import { test, expect } from "./fixtures";
import { selectOption, uniqueSuffix } from "./helpers";

// Flujo 6: contactos. Se crea un contacto desde su propia vista, se le anota
// una deuda entrando al formulario con el contacto ya elegido (?contacto=),
// la deuda aparece en su detalle y en la lista, el cambio de nombre llega a
// /deudas y, mientras tenga deudas, el contacto no se puede eliminar.
test("contacto: alta, deuda desde su detalle, renombrar y borrado bloqueado", async ({
  page,
}) => {
  const contact = `Contacto E2E ${uniqueSuffix()}`;
  // Sin subcadena común con el nombre original: al final se comprueba que el
  // viejo ya no aparece.
  const renamed = `Renombrado E2E ${uniqueSuffix()}`;
  const description = `Mercancía E2E ${uniqueSuffix()}`;

  // Alta desde /contactos/nuevo: redirige al detalle del contacto nuevo.
  await page.goto("/contactos/nuevo");
  await page.getByLabel("Nombre", { exact: true }).fill(contact);
  await page.getByLabel("Teléfono (opcional)").fill("+53 5 555 0101");
  await page.getByRole("button", { name: "Crear contacto" }).click();
  // (?!nuevo) — /contactos/nuevo no debe hacer match; se espera /contactos/[id].
  await page.waitForURL(/\/contactos\/(?!nuevo)[^/]+$/);
  const contactUrl = page.url();

  await expect(page.getByRole("heading", { level: 1, name: contact })).toBeVisible();
  // Recién creado no tiene nada: cada sección lo dice en vez de quedar vacía.
  await expect(page.getByText("Sin deudas con este contacto")).toBeVisible();
  await expect(
    page.getByText("Sin mensualidades con este contacto")
  ).toBeVisible();

  // «+ Nueva deuda» abre el formulario con este contacto ya elegido: no se
  // pide un nombre nuevo.
  await page.getByRole("link", { name: "+ Nueva deuda" }).click();
  await page.waitForURL(/\/deudas\/nueva\?contacto=/);
  await expect(
    page
      .locator("label")
      .filter({ has: page.getByText("Contacto", { exact: true }) })
      .getByRole("combobox")
  ).toContainText(contact);
  await expect(page.getByPlaceholder("Nombre del contacto")).toHaveCount(0);

  await page.getByLabel("Descripción").fill(description);
  await page.getByLabel("Monto total").fill("1500");
  await selectOption(page, "Moneda", "CUP");
  await page.getByRole("button", { name: "Crear deuda" }).click();
  // (?!nueva) — /deudas/nueva no debe hacer match; se espera /deudas/[id].
  await page.waitForURL(/\/deudas\/(?!nueva)[^/]+$/);

  // La deuda aparece en el detalle del contacto: KPI «Me debe» y su fila en
  // la sección «Deudas», con la descripción de título.
  await page.goto(contactUrl);
  await expect(
    page.getByText("Me debe", { exact: true }).locator("xpath=..")
  ).toContainText("1 500 CUP");
  const deudas = page.locator("section", {
    has: page.getByRole("heading", { name: "Deudas", exact: true }),
  });
  const debtRow = deudas.getByRole("link", { name: description });
  await expect(debtRow).toContainText("Por cobrar");
  await expect(debtRow).toContainText("1 500 CUP");
  await expect(debtRow).toContainText("pendiente");
  await expect(page.getByText("Sin deudas con este contacto")).toHaveCount(0);

  // /contactos: una sola fila (un solo enlace) por contacto, con lo que tiene
  // abierto y lo que debe.
  await page.goto("/contactos");
  const contactRow = page.getByRole("link", { name: contact });
  await expect(contactRow).toContainText("1 deuda abierta");
  await expect(contactRow).toContainText("+53 5 555 0101");
  await expect(contactRow).toContainText("1 500 CUP");
  await expect(contactRow).toContainText("me debe");

  // El filtro «Les debo» lo esconde (me debe él) y «Me deben» lo conserva.
  const filter = page.getByRole("navigation", { name: "Filtrar contactos" });
  await filter.getByRole("link", { name: "Les debo" }).click();
  await page.waitForURL(/\/contactos\?ver=pagar$/);
  await expect(contactRow).toHaveCount(0);
  await filter.getByRole("link", { name: "Me deben" }).click();
  await page.waitForURL(/\/contactos\?ver=cobrar$/);
  await contactRow.click();
  await page.waitForURL(contactUrl);

  // Renombrar desde «Datos del contacto»: el título cambia en el sitio…
  await page.getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Nombre", { exact: true }).fill(renamed);
  await page.getByRole("button", { name: "Guardar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: renamed })).toBeVisible();
  // …y el teléfono, que no se tocó, sigue ahí (la edición manda los tres datos).
  const datos = page.locator("section", {
    has: page.getByRole("heading", { name: "Datos del contacto" }),
  });
  await expect(datos).toContainText("+53 5 555 0101");
  await expect(datos.getByRole("link", { name: "Llamar" })).toHaveAttribute(
    "href",
    "tel:+5355550101"
  );

  // …y la deuda aparece en /deudas con el nombre nuevo, no con el viejo.
  await page.goto("/deudas");
  const debtCard = page.getByRole("link", { name: renamed });
  await expect(debtCard).toContainText(description);
  await expect(debtCard).toContainText("1 500 CUP");
  await expect(debtCard).toContainText("por cobrar");
  await expect(page.getByRole("link", { name: contact })).toHaveCount(0);

  // Con una deuda, eliminar el contacto está bloqueado: el aviso explica por
  // qué y el contacto sigue donde estaba.
  await page.goto(contactUrl);
  await page.getByRole("button", { name: "Eliminar contacto" }).click();
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  await expect(page.getByText("Este contacto tiene deudas")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Eliminar contacto" })
  ).toBeVisible();
  await page.reload();
  expect(page.url()).toBe(contactUrl);
  await expect(page.getByRole("heading", { level: 1, name: renamed })).toBeVisible();
});
