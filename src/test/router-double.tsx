// Doble del refresco del router de Next para tests de componentes.
//
// El `refresh: vi.fn()` habitual no hace nada, así que la transición de
// `useRefresh` termina al instante y no deja probar la ventana que importa:
// la que va de «la action ya volvió» a «la página refrescada está pintada».
// Este doble imita lo que hace Next con `router.refresh()`: guarda como
// estado una PROMESA dentro de una transición y el árbol la lee con `use()`,
// de modo que React conserva la pantalla vieja hasta que la promesa resuelve.
//
// Uso:
//   const router = createRouterDouble();
//   mocks.refresh.mockImplementation(router.refresh);
//   render(
//     <router.Page>{(version) => <Formulario key={version} … />}</router.Page>
//   );
//   …
//   await router.settle({ changed: true });  // llega la página nueva
//   await router.settle({ changed: false }); // el refresco no trae nada
//
// `version` hace de «datos del servidor»: empieza en 0 y sube con cada
// refresco que trae cambios.
//
// OJO con `act`: lo que dispara `refresh()` no puede ocurrir dentro del `act`
// SÍNCRONO de fireEvent (React avisa «A component suspended inside an `act`
// scope» y pierde la continuación del render suspendido: el refresco ya no
// termina nunca). O bien el refresco sale tras un `await` de la action — fuera
// de ese `act`, como en los formularios reales, y se espera con `waitFor` —,
// o bien el toque va en `await act(async () => …)`.

import { startTransition, use, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { act } from "@testing-library/react";

type RouterState = number | Promise<number>;

export function createRouterDouble() {
  let version = 0;
  let setRouterState: ((state: RouterState) => void) | null = null;
  let resolvePending: ((version: number) => void) | null = null;

  function Page({ children }: { children: (version: number) => ReactNode }) {
    const [state, setState] = useState<RouterState>(version);
    useEffect(() => {
      setRouterState = setState;
      return () => {
        setRouterState = null;
      };
    }, []);
    // Como el router de Next: con el estado pendiente, el render se suspende
    // y la transición no se confirma hasta que llega el árbol nuevo.
    const current = typeof state === "number" ? state : use(state);
    return <>{children(current)}</>;
  }

  return {
    Page,

    /** Lo que se le da al mock de `useRouter().refresh`. */
    refresh: () => {
      // Desmontado (el test ya terminó): como el router real, no falla.
      if (!setRouterState) return;
      const setState = setRouterState;
      const pending = new Promise<number>((resolve) => {
        resolvePending = resolve;
      });
      startTransition(() => setState(pending));
    },

    /** ¿Hay un refresco pedido que todavía no ha terminado? */
    isPending: () => resolvePending !== null,

    /**
     * Termina el refresco en vuelo: con datos nuevos (`changed`, sube la
     * versión) o devolviendo exactamente lo que ya había.
     */
    settle: async ({ changed }: { changed: boolean }) => {
      const resolve = resolvePending;
      if (!resolve) throw new Error("No hay ningún refresco en vuelo");
      resolvePending = null;
      if (changed) version += 1;
      await act(async () => {
        resolve(version);
      });
    },
  };
}
