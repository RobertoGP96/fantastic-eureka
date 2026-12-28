// Caché en memoria del proceso para datos de TERCEROS (hoy, las tasas de
// elTOQUE), iguales para todos los usuarios. Se usa en vez del Data Cache de
// Next porque ese lo invalida cada `revalidatePath("/")`: registrar un gasto
// volvía a pedir unas tasas que no han cambiado. En Vercel cada instancia
// tiene la suya, y no pasa nada: solo ahorra peticiones.

interface StaleCacheOptions<T> {
  load: () => Promise<T>;
  /** Mientras el dato tenga menos de esto, no se vuelve a pedir. */
  ttlMs: number;
  /** Si la recarga falla, se sirve el dato anterior hasta esta edad. */
  maxStaleMs: number;
  /** Tras un fallo no se reintenta hasta que pase este tiempo. */
  retryMs: number;
  now?: () => number;
}

/**
 * Devuelve un lector cacheado de `load`. Las lecturas simultáneas comparten
 * una sola petición; un fallo sirve el último dato bueno si no es demasiado
 * viejo y, si no lo hay, lanza el error.
 */
export function createStaleCache<T>({
  load,
  ttlMs,
  maxStaleMs,
  retryMs,
  now = Date.now,
}: StaleCacheOptions<T>): () => Promise<T> {
  let cached: { data: T; at: number } | null = null;
  let failure: { error: unknown; at: number } | null = null;
  let inFlight: Promise<T> | null = null;

  const reload = () => {
    inFlight ??= load()
      .then(
        (data) => {
          cached = { data, at: now() };
          failure = null;
          return data;
        },
        (error: unknown) => {
          failure = { error, at: now() };
          throw error;
        }
      )
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  };

  return async () => {
    const at = now();
    if (cached && at - cached.at < ttlMs) return cached.data;
    try {
      if (failure && at - failure.at < retryMs) throw failure.error;
      return await reload();
    } catch (error) {
      if (cached && at - cached.at < maxStaleMs) return cached.data;
      throw error;
    }
  };
}
