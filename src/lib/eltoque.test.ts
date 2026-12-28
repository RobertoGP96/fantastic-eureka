import { afterEach, beforeEach, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const RATES = {
  fecha: "2026-12-17",
  hora: "10:32:05",
  tasas: [{ moneda: "USD", valor: 470 }],
};
const fetchMock = vi.fn();

// La caché vive en el módulo: cada test lo carga de nuevo.
const load = () => import("./eltoque");

beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("ELTOQUE_API_KEY", "clave");
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

it("isEltoqueConfigured exige una clave no vacía", async () => {
  const { isEltoqueConfigured } = await load();
  expect(isEltoqueConfigured()).toBe(true);
  vi.stubEnv("ELTOQUE_API_KEY", "  ");
  expect(isEltoqueConfigured()).toBe(false);
});

it("manda la clave en la cabecera y no repite las peticiones", async () => {
  fetchMock.mockImplementation(async (url: string) =>
    Response.json(url.includes("historico") ? { monedas: [] } : RATES)
  );
  const { eltoqueRates } = await load();
  await eltoqueRates();
  const { current } = await eltoqueRates();
  expect(current.rates.get("USD")).toBe(4_700_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  for (const [url, init] of fetchMock.mock.calls) {
    expect(url).toMatch(/^https:\/\/tasas\.eltoque\.com\/v2\//);
    expect(url).not.toContain("clave");
    expect(init.headers.Authorization).toBe("Bearer clave");
  }
});

it("si falla solo el histórico, las tasas salen igual", async () => {
  fetchMock.mockImplementation(async (url: string) =>
    url.includes("historico")
      ? new Response("", { status: 500 })
      : Response.json(RATES)
  );
  const { eltoqueRates } = await load();
  const { current, history } = await eltoqueRates();
  expect(current.rates.size).toBe(1);
  expect(history.size).toBe(0);
});

it("sin tasas lanza, para que WidgetGuard lo pinte en su celda", async () => {
  fetchMock.mockImplementation(async () => new Response("", { status: 401 }));
  const { eltoqueRates } = await load();
  await expect(eltoqueRates()).rejects.toThrow("HTTP 401");
});
