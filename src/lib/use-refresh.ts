"use client";

import { useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";

export interface PageRefresh {
  /** true desde `refresh()` hasta que React pinta el árbol refrescado. */
  refreshing: boolean;
  /** Pide el refresco. Va en la rama de éxito, junto a `setSaving(false)`. */
  refresh: () => void;
}

/**
 * Refresco de la página tras una server action que NO navega ni cierra nada:
 * los controles EN SITIO de una página (saldar u omitir una cuota, cambiar la
 * cuenta habitual).
 *
 * ÁMBITO. Solo para controles que viven en la página. Un formulario de drawer
 * NO lo usa ni llama a `router.refresh()`: cierra con `close()` /
 * `closeAndGo()` de `useFormDrawer`, su contenido se desmonta y los datos
 * nuevos llegan por props con el `revalidatePath` de la action.
 *
 * POR QUÉ EXISTE. Tras el éxito esos controles se quedaban deshabilitados
 * hasta que la página refrescada los re-montaba con otra `key` o los
 * retiraba: sin datos nuevos, nada los soltaba salvo recargar a mano. En 1 de
 * 14 corridas del E2E de deudas el cobro quedó guardado pero 10 s después la
 * pantalla seguía con la cuota vieja y con «Cobrar» y «Omitir»
 * deshabilitados, sin error (no se capturó si faltaba la respuesta de la
 * action o la del refresco).
 *
 * CONTRATO. El formulario deshabilita sus controles con
 * `saving || refreshing`: `saving` es suyo y cubre la action en vuelo;
 * `refreshing` es de este hook y va desde `refresh()` hasta que React PINTA
 * el árbol refrescado. En la rama de éxito llama a `refresh()` y devuelve
 * `saving` a false en la misma tanda (React pinta juntos `refreshing = true`
 * y `saving = false`: no hay ningún render con los dos en false). Así, tras
 * un éxito el control SOLO lo suelta este hook, cuando el refresco se
 * asienta:
 *   · con datos nuevos, la página re-monta el formulario con otra `key` (o lo
 *     retira) y la instancia nueva nace libre. Las `key` siguen haciendo
 *     falta para re-inicializar monto y cuenta, ya no para soltar el botón;
 *   · si el refresco no trae nada (falló en silencio o los datos son los
 *     mismos), la transición termina igual y el control se suelta sobre los
 *     datos viejos: un segundo intento recibe la respuesta del propio
 *     servidor («La cuota no está pendiente») en vez de un botón muerto. Por
 *     eso un control cuya action NO se pueda repetir sin daño debe vaciar sus
 *     campos al guardar.
 *
 * CÓMO. `router.refresh()` despacha el estado nuevo del router dentro de una
 * transición; llamarlo desde `useTransition` mete el `pending` de este hook
 * en esa misma transición, así que vuelve a false en el commit que pinta el
 * árbol refrescado, haya cambiado algo o no. Si la petición del refresco
 * falla (sin red, respuesta que no es 200), Next recarga el documento entero.
 *
 * UN SOLO CAMINO DE REFRESCO. La respuesta de la action ya trae la ruta
 * re-renderizada (toda action que muta llama a `revalidatePath`), pero no se
 * cuenta con ese árbol: según el código de Next 15.5 (leído, no medido), lo
 * habitual es que `router.refresh()` se despache antes de que el router lo
 * aplique y su estado pendiente lo sustituya; si alguna vez se pinta primero,
 * el formulario re-montado nace libre sobre datos frescos y no pasa nada. El
 * camino del que depende la pantalla es este `router.refresh()`, el que
 * ejercitan los E2E. No se ha quitado: fiarse solo de la respuesta de la
 * action ahorraría una petición y un render del servidor por operación, pero
 * antes hay que verificarlo en navegador.
 *
 * LÍMITE. No hay temporizador: una petición de refresco que no termina
 * mantiene el control deshabilitado mientras dure. Soltarlo por tiempo sobre
 * datos viejos reabriría el doble envío que este bloqueo evita. Tampoco cubre
 * una action que no vuelve: eso es `saving`, del formulario.
 */
export function useRefresh(): PageRefresh {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();

  const refresh = useCallback(() => {
    startRefresh(() => router.refresh());
  }, [router]);

  return { refreshing, refresh };
}
