import { afterEach, describe, expect, it, vi } from "vitest";
import {
  MAX_WIDGETS,
  normalizeDashboardPrefs,
  parseDashboardPrefs,
  type DashboardPrefs,
} from "@/lib/dashboard-prefs";
import type { ServiceContext } from "./context";
import { saveDashboardPrefs } from "./dashboard-service";

// Doble mínimo de Prisma: el servicio solo hace `findMany` por id + usuario
// en cuatro modelos y un `user.update`. (El fake de src/test/fake-db.ts no
// entiende `id: { in }` ni tiene el modelo `user`.) Cada fila es `id → dueño`.

type Owners = Record<string, string>;

interface Seed {
  account?: Owners;
  currency?: Owners;
  debt?: Owners;
  paymentPlan?: Owners;
}

function createDb(seed: Seed = {}) {
  const queries: string[] = [];
  const saved: { userId: string; json: string }[] = [];
  const model = (name: keyof Seed) => ({
    findMany: async (args: {
      where: { id: { in: string[] }; userId: string };
      select: { id: true };
    }) => {
      queries.push(name);
      return Object.entries(seed[name] ?? {})
        .filter(
          ([id, owner]) =>
            args.where.id.in.includes(id) && owner === args.where.userId
        )
        .map(([id]) => ({ id }));
    },
  });
  const db = {
    account: model("account"),
    currency: model("currency"),
    debt: model("debt"),
    paymentPlan: model("paymentPlan"),
    user: {
      update: async (args: {
        where: { id: string };
        data: { dashboardPrefs: string };
      }) => {
        saved.push({ userId: args.where.id, json: args.data.dashboardPrefs });
        return { id: args.where.id };
      },
    },
  };
  return { db: db as unknown as ServiceContext["db"], queries, saved };
}

type FakeDb = ReturnType<typeof createDb>;

const ctx = (fake: FakeDb, userId = "u1"): ServiceContext => ({
  db: fake.db,
  userId,
});

/** Lo que quedó guardado, tal como lo leerá Inicio. */
const stored = (fake: FakeDb): DashboardPrefs =>
  parseDashboardPrefs(fake.saved.at(-1)?.json);

const input = (widgets: unknown[], accountIds: string[] | null = null) => ({
  sections: [{ key: "accounts", visible: true }],
  widgets,
  accountIds,
});

const OWN: Seed = {
  account: { a1: "u1", ajena: "u2" },
  currency: { cup: "u1", usd: "u1", eur: "u2" },
  debt: { "debt-1": "u1", "debt-ajena": "u2" },
  paymentPlan: { "plan-1": "u1", "plan-ajeno": "u2" },
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("saveDashboardPrefs", () => {
  it("guarda y devuelve intacto cada tipo de gadget", async () => {
    const fake = createDb(OWN);
    const widgets = [
      { id: "w1", type: "accountCard", size: "sm", accountId: "a1", showMovements: true, showDenominations: false },
      { id: "w2", type: "currencyTotals", size: "md" },
      { id: "w3", type: "ratePair", size: "sm", fromCurrencyId: "usd", toCurrencyId: "cup" },
      { id: "w4", type: "incomeCard", size: "md", accountId: "a1", variant: "dark", metric: "net", defaultPeriod: "week", title: "Mi caja", showTabs: false, showDelta: true, showIncome: true, showExpense: false, showNet: true },
      { id: "w5", type: "activityMap", size: "lg" },
      { id: "w6", type: "debtsSummary", size: "md", debtDirection: "receivable", rows: 5 },
      { id: "w7", type: "debtCard", size: "sm", debtId: "debt-1" },
      { id: "w8", type: "plansSummary", size: "lg", planKind: "pay", rows: 0 },
      { id: "w9", type: "planCard", size: "md", planId: "plan-1" },
      { id: "w10", type: "eltoqueRates", size: "lg", rateCodes: ["USD", "ZELLE"] },
    ];

    const result = await saveDashboardPrefs(ctx(fake), input(widgets));

    expect(result).toEqual({ success: true, data: undefined });
    expect(fake.saved).toHaveLength(1);
    expect(fake.saved[0].userId).toBe("u1");
    // Ni el esquema Zod ni la normalización se comen un campo de config.
    expect(stored(fake).widgets).toEqual(widgets);
  });

  it("descarta en silencio los gadgets de una deuda o mensualidad ajena", async () => {
    const fake = createDb(OWN);

    const result = await saveDashboardPrefs(
      ctx(fake),
      input([
        { id: "ajena", type: "debtCard", debtId: "debt-ajena" },
        { id: "mia", type: "debtCard", debtId: "debt-1" },
        { id: "ajeno", type: "planCard", planId: "plan-ajeno" },
        { id: "mio", type: "planCard", planId: "plan-1" },
        { id: "borrada", type: "debtCard", debtId: "ya-no-existe" },
        { id: "resumen", type: "debtsSummary" },
      ])
    );

    expect(result.success).toBe(true);
    expect(stored(fake).widgets.map((w) => w.id)).toEqual([
      "mia",
      "mio",
      "resumen",
    ]);
  });

  it("lo mismo con cuentas y monedas ajenas (también en accountIds)", async () => {
    const fake = createDb(OWN);

    await saveDashboardPrefs(
      ctx(fake),
      input(
        [
          { id: "c-ajena", type: "accountCard", accountId: "ajena" },
          { id: "c-mia", type: "accountCard", accountId: "a1" },
          { id: "i-ajena", type: "incomeCard", accountId: "ajena" },
          { id: "i-todas", type: "incomeCard" },
          { id: "t-ajena", type: "ratePair", fromCurrencyId: "eur", toCurrencyId: "cup" },
          { id: "t-mia", type: "ratePair", fromCurrencyId: "usd", toCurrencyId: "cup" },
        ],
        ["a1", "ajena"]
      )
    );

    const prefs = stored(fake);
    expect(prefs.widgets.map((w) => w.id)).toEqual([
      "c-mia",
      "i-todas",
      "t-mia",
    ]);
    expect(prefs.accountIds).toEqual(["a1"]);
  });

  it("el dueño es el del contexto: otro usuario no conserva mis ids", async () => {
    const fake = createDb(OWN);

    await saveDashboardPrefs(
      ctx(fake, "u2"),
      input([
        { id: "d", type: "debtCard", debtId: "debt-1" },
        { id: "p", type: "planCard", planId: "plan-1" },
        { id: "suya", type: "debtCard", debtId: "debt-ajena" },
      ])
    );

    expect(fake.saved[0].userId).toBe("u2");
    expect(stored(fake).widgets.map((w) => w.id)).toEqual(["suya"]);
  });

  it("consulta una vez por modelo, y solo los que algún gadget referencia", async () => {
    const fake = createDb(OWN);

    await saveDashboardPrefs(
      ctx(fake),
      input([
        { id: "d1", type: "debtCard", debtId: "debt-1" },
        { id: "d2", type: "debtCard", debtId: "debt-1" },
        { id: "d3", type: "debtCard", debtId: "debt-ajena" },
      ])
    );
    expect(fake.queries).toEqual(["debt"]);

    const empty = createDb(OWN);
    await saveDashboardPrefs(
      ctx(empty),
      input([
        { id: "r1", type: "debtsSummary" },
        { id: "r2", type: "plansSummary" },
      ])
    );
    expect(empty.queries).toEqual([]);
    expect(stored(empty).widgets).toHaveLength(2);
  });

  it("lo guardado ya está normalizado (guardarlo otra vez no lo cambia)", async () => {
    const fake = createDb(OWN);

    await saveDashboardPrefs(
      ctx(fake),
      input([
        { id: "r", type: "debtsSummary", debtDirection: "raro", rows: 4 },
        { id: "sin-id", type: "planCard" },
        { id: "p", type: "planCard", planId: "plan-1", size: "xxl" },
      ])
    );

    const first = stored(fake);
    expect(first.widgets).toEqual([
      { id: "r", type: "debtsSummary", size: "md", debtDirection: "all", rows: 3 },
      { id: "p", type: "planCard", size: "sm", planId: "plan-1" },
    ]);
    expect(normalizeDashboardPrefs(first)).toEqual(first);

    await saveDashboardPrefs(ctx(fake), first);
    expect(stored(fake)).toEqual(first);
  });

  it("un `rows` numérico fuera de 0/3/5 se guarda como 3, no rechaza todo", async () => {
    // El contrato móvil promete normalizarlo: con un rango en el esquema, un
    // 12 o un 2.5 tumbaban las preferencias enteras (orden y demás gadgets).
    const fake = createDb(OWN);
    const result = await saveDashboardPrefs(
      ctx(fake),
      input([
        { id: "w1", type: "debtsSummary", rows: 12 },
        { id: "w2", type: "plansSummary", rows: 2.5 },
        { id: "w3", type: "debtsSummary", rows: -1 },
      ])
    );

    expect(result).toEqual({ success: true, data: undefined });
    expect(stored(fake).widgets.map((widget) => widget.rows)).toEqual([3, 3, 3]);
  });

  it("rechaza una forma inválida sin escribir nada", async () => {
    const fake = createDb(OWN);
    const tooMany = Array.from({ length: MAX_WIDGETS + 1 }, (_, i) => ({
      id: `w${i}`,
      type: "debtsSummary",
    }));

    for (const bad of [
      null,
      { widgets: [] },
      input(tooMany),
      input([{ id: "w", type: "debtsSummary", rows: "3" }]),
      input([{ id: "w", type: "debtCard", debtId: "" }]),
    ]) {
      expect(await saveDashboardPrefs(ctx(fake), bad)).toEqual({
        success: false,
        error: "Preferencias inválidas",
      });
    }
    expect(fake.saved).toEqual([]);
    expect(fake.queries).toEqual([]);
  });

  it("si la BD falla devuelve el mensaje amigable y no lanza", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fake = createDb(OWN);
    (fake.db as unknown as { debt: { findMany: () => Promise<never> } }).debt.findMany =
      async () => {
        throw new Error("sin conexión");
      };

    const result = await saveDashboardPrefs(
      ctx(fake),
      input([{ id: "d", type: "debtCard", debtId: "debt-1" }])
    );

    expect(result).toMatchObject({
      success: false,
      error: "No se pudieron guardar las preferencias",
    });
    expect(fake.saved).toEqual([]);
  });
});
