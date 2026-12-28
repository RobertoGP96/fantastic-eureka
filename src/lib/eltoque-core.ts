// Tasas de elTOQUE (mercado informal de Cuba): lógica pura del gadget
// «Tasas elTOQUE». Solo informativas: NO son `ExchangeRate` ni entran en
// saldos, métricas o conversiones. La petición vive en eltoque.ts.
//
// API v2 (https://tasas.eltoque.com/docs/): `valor` = CUP por 1 unidad y
// fechas en hora de La Habana. La respuesta es de un tercero, así que se lee
// con tolerancia: lo que no encaja se ignora, sin tumbar el resto.
import { RATE_SCALE } from "@/lib/money";

/**
 * Tasas que se pueden elegir, en el orden en que se pintan. `code` es el
 * código público de la API. MLC no está: elTOQUE dejó de publicarla.
 */
export const ELTOQUE_RATES = [
  { code: "USD", label: "USD", name: "Dólar" },
  { code: "EUR", label: "EUR", name: "Euro" },
  { code: "CLA", label: "Clásica", name: "Tarjeta en USD" },
  { code: "ZELLE", label: "Zelle", name: "Pago en USD" },
  { code: "CAD", label: "CAD", name: "Dólar canadiense" },
  { code: "MXN", label: "MXN", name: "Peso mexicano" },
  { code: "USDT_TRC20", label: "USDT", name: "Tether (TRC20)" },
  { code: "BTC", label: "BTC", name: "Bitcoin" },
  { code: "TRX", label: "TRX", name: "Tron" },
] as const;

export type EltoqueCode = (typeof ELTOQUE_RATES)[number]["code"];

export const DEFAULT_ELTOQUE_CODES: readonly EltoqueCode[] = [
  "USD",
  "EUR",
  "CLA",
];

/** Códigos conocidos de `value`, sin repetir y en el orden del catálogo. */
export function pickEltoqueCodes(value: readonly unknown[]): EltoqueCode[] {
  return ELTOQUE_RATES.map((rate) => rate.code).filter((code) =>
    value.includes(code)
  );
}

export interface EltoqueRates {
  /** Día y hora de La Habana de la respuesta («2026-12-17», «10:32:05»). */
  date: string;
  time: string;
  /** Código → CUP por unidad, ×10 000. */
  rates: ReadonlyMap<string, number>;
}

export interface EltoqueDay {
  date: string;
  rateScaled: number;
}

/** Código → un punto por día, en orden cronológico ascendente. */
export type EltoqueHistory = ReadonlyMap<string, readonly EltoqueDay[]>;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}(:\d{2})?$/;

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** La API da decimales; aquí pasan a enteros escalados, como toda tasa. */
function toRateScaled(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const scaled = Math.round(value * RATE_SCALE);
  return scaled > 0 && Number.isSafeInteger(scaled) ? scaled : null;
}

/** Lee `GET /v2/tasas`. Lanza si la respuesta no tiene la forma esperada. */
export function parseEltoqueRates(json: unknown): EltoqueRates {
  const { fecha, hora, tasas } = record(json);
  if (
    typeof fecha !== "string" ||
    !DATE.test(fecha) ||
    typeof hora !== "string" ||
    !TIME.test(hora) ||
    !Array.isArray(tasas)
  ) {
    throw new Error("Respuesta de tasas de elTOQUE no reconocida");
  }
  const rates = new Map<string, number>();
  for (const item of tasas) {
    const { moneda, valor } = record(item);
    const rateScaled = toRateScaled(valor);
    if (typeof moneda === "string" && rateScaled !== null) {
      rates.set(moneda, rateScaled);
    }
  }
  return { date: fecha, time: hora, rates };
}

/** Lee `GET /v2/historico`. Lo que no se entiende queda fuera. */
export function parseEltoqueHistory(json: unknown): EltoqueHistory {
  const history = new Map<string, EltoqueDay[]>();
  for (const item of list(record(json).monedas)) {
    const { moneda, dias } = record(item);
    if (typeof moneda !== "string") continue;
    const days: EltoqueDay[] = [];
    for (const day of list(dias)) {
      const { fecha, valor } = record(day);
      const rateScaled = toRateScaled(valor);
      if (typeof fecha === "string" && DATE.test(fecha) && rateScaled !== null) {
        days.push({ date: fecha, rateScaled });
      }
    }
    days.sort((a, b) => a.date.localeCompare(b.date));
    history.set(moneda, days);
  }
  return history;
}

/** Día de calendario anterior a `date` (AAAA-MM-DD), sin zonas horarias. */
export function previousDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

export interface EltoqueRow {
  code: EltoqueCode;
  label: string;
  name: string;
  /** CUP por unidad, ×10 000. */
  rateScaled: number;
  /** Diferencia con el cierre del día anterior; null si no se conoce. */
  deltaScaled: number | null;
  /** Cierres diarios más el valor de ahora, para el mini-gráfico. */
  trend: number[];
}

/**
 * Filas del gadget para los códigos elegidos. Los que elTOQUE no publica
 * ahora mismo no salen. La variación exige el cierre de AYER exacto: con uno
 * más viejo el rótulo «día anterior» mentiría.
 */
export function eltoqueRows(
  codes: readonly string[],
  current: EltoqueRates,
  history: EltoqueHistory
): EltoqueRow[] {
  const yesterday = previousDay(current.date);
  return ELTOQUE_RATES.flatMap(({ code, label, name }) => {
    const rateScaled = current.rates.get(code);
    if (!codes.includes(code) || rateScaled === undefined) return [];
    const days = history.get(code) ?? [];
    const close = days.find((day) => day.date === yesterday);
    return {
      code,
      label,
      name,
      rateScaled,
      deltaScaled: close ? rateScaled - close.rateScaled : null,
      trend: [...days.map((day) => day.rateScaled), rateScaled],
    };
  });
}

/** Momento de la respuesta como fecha de pared, para `fmtDateTime`. */
export function eltoqueUpdatedAt({ date, time }: EltoqueRates): Date {
  const [year, month, day] = date.split("-").map(Number);
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(year, month - 1, day, hours, minutes);
}
