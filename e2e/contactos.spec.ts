import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures";
import { selectOption, uniqueSuffix } from "./helpers";

// Flujo 5: contactos. Todo el módulo trabaja en drawers (no hay
// /contactos/nuevo): se entra al alta por `/contactos#panel=nuevo-contacto`.
//
// Desktop y mobile comparten la BD dentro de una corrida: nunca se cuentan
// filas ni se miran totales de la lista, solo la fila y la ficha de los
// contactos de ESTA ejecución (nombres con sufijo único y sin subcadenas
// comunes entre sí: los enlaces se localizan por subcadena).

/** Drawer (vaul = diálogo) por su título. */
const drawer = (page: Page, title: string) =>
  page.getByRole("dialog", { name: title });

/** Da de alta un contacto por el drawer y devuelve la URL de su ficha. */
async function createContact(page: Page, name: string, phone?: string) {
  // Por enlace de entrada y no pulsando «Nuevo contacto»: con la lista vacía
  // ese botón existe dos veces (cabecera y estado vacío).
  await page.goto("/contactos#panel=nuevo-contacto");
  const form = drawer(page, "Nuevo contacto");
  await form.getByLabel("Nombre", { exact: true }).fill(name);
  if (phone) await form.getByLabel("Teléfono (opcional)").fill(phone);
  await form.getByRole("button", { name: "Crear contacto" }).click();
  await page.waitForURL(/\/contactos\/[^/#?]+$/);
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  return page.url();
}

/** Anota una deuda por cobrar de 1 500 CUP desde la ficha abierta. */
async function createDebtFromFicha(page: Page, description: string) {
  await page.getByRole("button", { name: "Nueva deuda" }).click();
  const form = drawer(page, "Nueva deuda");
  // El contacto ya viene decidido: no se pide un nombre.
  await expect(form.getByPlaceholder("Nombre del contacto")).toHaveCount(0);
  await form.getByLabel("Descripción").fill(description);
  await form.getByLabel("Monto total").fill("1500");
  await selectOption(page, "Moneda", "CUP");
  await form.getByRole("button", { name: "Crear deuda" }).click();
  await page.waitForURL(/\/deudas\/[^/#?]+$/);
}

const teDebe = (page: Page) =>
  page.getByText("Te debe", { exact: true }).locator("xpath=..");

test("contacto: alta, deuda desde su ficha, lista, renombrar y borrado bloqueado", async ({
  page,
}) => {
  const contact = `Contacto E2E ${uniqueSuffix()}`;
  const renamed = `Renombrado E2E ${uniqueSuffix()}`;
  const description = `Mercancía E2E ${uniqueSuffix()}`;

  const contactUrl = await createContact(page, contact, "+53 5 555 0101");

  // Recién creado no tiene nada.
  await expect(page.getByText("Sin saldo pendiente")).toBeVisible();
  await expect(
    page.getByText(`Todavía no hay deudas, mensualidades ni facturas con ${contact}.`)
  ).toBeVisible();
  // Enlaces rápidos del teléfono: llamar y, al llevar prefijo, WhatsApp.
  await expect(page.locator('a[href="tel:+5355550101"]')).toBeVisible();
  await expect(page.getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
    "href",
    "https://wa.me/5355550101"
  );

  await createDebtFromFicha(page, description);

  // La deuda aparece en la ficha: KPI «Te debe» y su fila en «Deudas abiertas».
  await page.goto(contactUrl);
  await expect(teDebe(page)).toContainText("1 500 CUP");
  await expect(page.getByText("1 deuda abierta")).toBeVisible();
  const openDebts = page.locator("section", {
    has: page.getByRole("heading", { name: "Deudas abiertas" }),
  });
  const debtRow = openDebts.getByRole("link", { name: description });
  await expect(debtRow).toContainText("Total 1 500 CUP");
  await expect(debtRow).toContainText("por cobrar");

  // En la lista: UNA fila-enlace con su teléfono, su saldo y sus deudas.
  await page.goto("/contactos");
  const row = page.getByRole("link", { name: contact });
  await expect(row).toContainText("+53 5 555 0101");
  await expect(row).toContainText("Te debe 1 500 CUP");
  await expect(row).toContainText("1 deuda abierta");

  // Buscador: sin coincidencias lo dice; por las cifras del teléfono vuelve.
  const search = page.getByPlaceholder("Buscar por nombre o teléfono");
  await search.fill(`nadie-${uniqueSuffix()}`);
  await expect(row).toHaveCount(0);
  await expect(page.getByText("Ningún contacto coincide")).toBeVisible();
  await search.fill("5550101");
  await expect(row).toBeVisible();

  // Filtro: está en «Me deben» y no en «Les debo».
  await page.goto("/contactos?ver=cobrar");
  await expect(page.getByRole("link", { name: contact })).toBeVisible();
  await page.goto("/contactos?ver=pagar");
  await expect(page.getByRole("link", { name: contact })).toHaveCount(0);

  // Renombrar desde la ficha: el teléfono no se toca.
  await page.goto(contactUrl);
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  const edit = drawer(page, "Editar contacto");
  await edit.getByLabel("Nombre", { exact: true }).fill(renamed);
  await edit.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: renamed })
  ).toBeVisible();
  await expect(page.locator('a[href="tel:+5355550101"]')).toBeVisible();

  // El nombre nuevo llega a /deudas (y sigue habiendo UN solo enlace suyo).
  await page.goto("/deudas");
  const debtLink = page.getByRole("link", { name: renamed });
  await expect(debtLink).toContainText(description);
  await expect(debtLink).toContainText("1 500 CUP");
  await expect(debtLink).toContainText("por cobrar");
  await expect(page.getByRole("link", { name: contact })).toHaveCount(0);

  // Con deudas no se puede eliminar: se explica en vez de confirmar.
  await page.goto(contactUrl);
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  const blocked = drawer(page, "No se puede eliminar todavía");
  await expect(blocked).toContainText("tiene 1 deuda registrada");
  await blocked.getByRole("button", { name: "Entendido" }).click();
  await page.reload();
  await expect(
    page.getByRole("heading", { level: 1, name: renamed })
  ).toBeVisible();
});

test("contacto: nombre repetido rechazado, fusión y eliminación", async ({
  page,
}) => {
  const source = `Duplicado E2E ${uniqueSuffix()}`;
  const target = `Destino E2E ${uniqueSuffix()}`;
  const lonely = `Efímero E2E ${uniqueSuffix()}`;
  const description = `Préstamo fusión E2E ${uniqueSuffix()}`;

  const sourceUrl = await createContact(page, source);
  await createDebtFromFicha(page, description);

  // La web no deja repetir un nombre (mayúsculas aparte); corrigiéndolo en
  // el mismo drawer se crea el segundo contacto.
  await page.goto("/contactos#panel=nuevo-contacto");
  const form = drawer(page, "Nuevo contacto");
  await form.getByLabel("Nombre", { exact: true }).fill(source.toUpperCase());
  await form.getByRole("button", { name: "Crear contacto" }).click();
  await expect(form.getByRole("alert")).toContainText(
    "Ya existe un contacto con ese nombre"
  );
  await form.getByLabel("Nombre", { exact: true }).fill(target);
  await form.getByRole("button", { name: "Crear contacto" }).click();
  await page.waitForURL(/\/contactos\/[^/#?]+$/);
  const targetUrl = page.url();
  expect(targetUrl).not.toBe(sourceUrl);

  // Fusionar el primero EN el segundo: se aterriza en la ficha que sobrevive
  // y la deuda viene con él.
  await page.goto(sourceUrl);
  await page.getByRole("button", { name: "Fusionar", exact: true }).click();
  const merge = drawer(page, "Fusionar contacto");
  await merge.getByRole("radio", { name: target }).click();
  await merge.getByRole("button", { name: `Fusionar con ${target}` }).click();
  await page.waitForURL(targetUrl);
  await expect(
    page.getByRole("heading", { level: 1, name: target })
  ).toBeVisible();
  await expect(teDebe(page)).toContainText("1 500 CUP");
  await expect(page.getByRole("link", { name: description })).toBeVisible();

  // El origen ya no existe.
  await page.goto("/contactos");
  await page.getByPlaceholder("Buscar por nombre o teléfono").fill(source);
  await expect(page.getByText("Ningún contacto coincide")).toBeVisible();

  // Un contacto sin deudas sí se elimina, previa confirmación.
  await createContact(page, lonely);
  await page.getByRole("button", { name: "Eliminar", exact: true }).click();
  const confirm = drawer(page, "¿Eliminar el contacto?");
  await expect(confirm).toContainText(`Se elimina «${lonely}»`);
  await confirm.getByRole("button", { name: "Eliminar", exact: true }).click();
  await page.waitForURL(/\/contactos$/);
  await page.getByPlaceholder("Buscar por nombre o teléfono").fill(lonely);
  await expect(page.getByText("Ningún contacto coincide")).toBeVisible();
});
