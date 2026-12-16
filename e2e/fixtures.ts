import { test as base, expect } from "@playwright/test";

// `test` de los specs: el mismo de Playwright, con un `page.goto` que además
// espera a que React termine de revelar lo que llegó en streaming.
//
// Next manda el contenido de cada <Suspense> en un `<div hidden id="S:n">` y
// lo mueve a su sitio con un script. Justo tras cargar pueden convivir un
// instante el nodo visible y su copia oculta, y un `getByLabel` o un
// `getByPlaceholder` (que no descartan lo oculto) lanzado nada más volver del
// `goto` fallaba entonces por modo estricto («resolved to 2 elements»). Se
// vio de forma intermitente y solo en el proyecto mobile; la causa más
// probable (no confirmada) es que ahí el layout se re-renderiza al hidratar
// —useIsMobile pasa a true y cambia el contexto del sidebar— y React pinta
// el contenido antes de que llegue el script. Al usuario no le afecta: la
// copia está oculta y desaparece sola.
export const test = base.extend({
  // `provide` y no `use` (el nombre habitual en Playwright): la regla de
  // hooks de React tomaba `use(page)` por el hook `use`.
  page: async ({ page }, provide) => {
    const goto = page.goto.bind(page);
    page.goto = async (url, options) => {
      const response = await goto(url, options);
      await page.waitForFunction(
        () => document.querySelector('div[hidden][id^="S:"]') === null
      );
      return response;
    };
    await provide(page);
  },
});

export { expect };
