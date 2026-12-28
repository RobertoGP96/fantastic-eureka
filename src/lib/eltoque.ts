import "server-only";

import { toLocalDateISO } from "@/lib/dates";
import {
  parseEltoqueHistory,
  parseEltoqueRates,
  type EltoqueHistory,
  type EltoqueRates,
} from "@/lib/eltoque-core";
import { createStaleCache } from "@/lib/stale-cache";

// Cliente de la API de tasas de elTOQUE. La Clave API es de la INSTANCIA
// (variable ELTOQUE_API_KEY), no de cada usuario, y nunca sale del servidor.

const API_URL = "https://tasas.eltoque.com";
const TIMEOUT_MS = 6_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Días de histórico del mini-gráfico. */
const HISTORY_DAYS = 30;

const apiKey = () => process.env.ELTOQUE_API_KEY?.trim() || null;

/** ¿Hay Clave API? Sin ella el gadget no se puede añadir ni cargar. */
export function isEltoqueConfigured(): boolean {
  return apiKey() !== null;
}

async function request(path: string): Promise<unknown> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${apiKey()}` },
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // La caché es la de createStaleCache (ver su cabecera).
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`elTOQUE ${path}: HTTP ${response.status}`);
  }
  return response.json();
}

const currentRates = createStaleCache({
  load: async () => parseEltoqueRates(await request("/v2/tasas")),
  ttlMs: 10 * MINUTE,
  maxStaleMs: 12 * HOUR,
  retryMs: MINUTE,
});

const dailyHistory = createStaleCache({
  load: async () => {
    const from = new Date();
    from.setDate(from.getDate() - HISTORY_DAYS);
    return parseEltoqueHistory(
      await request(`/v2/historico?desde=${toLocalDateISO(from)}`)
    );
  },
  // El histórico se recalcula una vez por hora.
  ttlMs: HOUR,
  maxStaleMs: 24 * HOUR,
  retryMs: MINUTE,
});

/**
 * Tasas de ahora y su histórico. Lanza si no hay tasas; sin histórico sigue
 * adelante (el gadget pierde solo la variación y el mini-gráfico).
 */
export async function eltoqueRates(): Promise<{
  current: EltoqueRates;
  history: EltoqueHistory;
}> {
  const [current, history] = await Promise.all([
    currentRates(),
    dailyHistory().catch((error: unknown): EltoqueHistory => {
      console.error("elTOQUE (histórico):", error);
      return new Map();
    }),
  ]);
  return { current, history };
}
