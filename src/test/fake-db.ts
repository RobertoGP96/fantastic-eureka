// Prisma de mentira EN MEMORIA para probar servicios sin Postgres. Imita solo
// lo que esos servicios usan de verdad, pero lo imita con las reglas que
// importan en producción:
//   · `$transaction` es todo o nada: si su función lanza, no queda nada
//     escrito (los servicios validan y abortan ahí dentro);
//   · `update` / `updateMany` mueven `updatedAt`, como `@updatedAt`; el pull
//     del móvil depende de ese cambio;
//   · al borrar un contacto se aplican sus FKs reales: Restrict en las deudas
//     (lanza P2003) y SetNull en los planes, que —igual que en Postgres— NO
//     mueve `updatedAt`.
// Por eso los servicios desvinculan los planes A MANO antes de borrar (un
// `updateMany` con `updatedAt` explícito) y bloquean la fila del contacto
// con otro `updateMany` (`lockContacts`): ambos aparecen en `fake.writes`.
//
// Un `where` admite igualdad, `OR`, `{ in: [...] }`, `{ not: valor }` y
// atravesar las relaciones de PARENTS. Si un servicio nuevo usa otra forma,
// se amplía aquí (un filtro no reconocido NO casa con nada, a propósito: es
// preferible un test rojo a uno verde por un filtro ignorado).
//
// Uso: `const fake = createFakeDb({ contact: [...] })` y pasar `fake.db` (o
// `fake.tx`, una transacción ya abierta, como hace el push móvil) como
// `ctx.db`. `fake.rows` son las filas vivas y `fake.writes` las escrituras
// en orden ("contact.delete"…).

import { Prisma } from "@prisma/client";
import type { Db } from "@/lib/services/context";

type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

// Filtro de campo de Prisma (`{ in }`, `{ not }`), frente a un valor escalar
// o una fecha, que se comparan por igualdad.
// Como Prisma, un campo `undefined` en `data` es «no enviado»: al crear, la
// columna queda en su valor por defecto (null en las opcionales, que es lo
// que leerá después el servicio); al actualizar, no se toca.
const created = (data: Row = {}): Row =>
  Object.fromEntries(
    Object.entries(data).map(([key, value]) => [key, value ?? null])
  );
const changed = (data: Row = {}): Row =>
  Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined)
  );

const isFilter = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" &&
  value !== null &&
  !Array.isArray(value) &&
  !(value instanceof Date);

const MODELS = [
  "contact",
  "debt",
  "paymentPlan",
  "syncTombstone",
  "currency",
  "account",
  "category",
  "transaction",
  "transactionDenomination",
  "cashCount",
  "debtPayment",
  "invoice",
  "invoiceItem",
  "invoicePayment",
  "receipt",
  "receiptLink",
] as const;

export type FakeModel = (typeof MODELS)[number];

interface Link {
  model: FakeModel;
  key: string;
}

// Relaciones «a uno» que un `where` puede atravesar (plan → su deuda).
const PARENTS: Partial<Record<FakeModel, Record<string, Link>>> = {
  paymentPlan: { debt: { model: "debt", key: "debtId" } },
  account: { currency: { model: "currency", key: "currencyId" } },
  transaction: {
    account: { model: "account", key: "accountId" },
    counterAccount: { model: "account", key: "counterAccountId" },
    currency: { model: "currency", key: "currencyId" },
    counterCurrency: { model: "currency", key: "counterCurrencyId" },
  },
  invoice: { currency: { model: "currency", key: "currencyId" } },
  invoicePayment: {
    invoice: { model: "invoice", key: "invoiceId" },
    transaction: { model: "transaction", key: "transactionId" },
  },
  debtPayment: { transaction: { model: "transaction", key: "transactionId" } },
  receiptLink: { receipt: { model: "receipt", key: "receiptId" } },
};

// Relaciones «a uno» vistas desde el lado que NO guarda la clave (el pago de
// un movimiento): un `include` las resuelve, null si no hay fila.
const BACK_REFERENCES: Partial<Record<FakeModel, Record<string, Link>>> = {
  transaction: {
    invoicePayment: { model: "invoicePayment", key: "transactionId" },
    debtPayment: { model: "debtPayment", key: "transactionId" },
  },
};

// Relaciones «a muchos» contables con `_count`.
const CHILDREN: Partial<Record<FakeModel, Record<string, Link>>> = {
  contact: {
    debts: { model: "debt", key: "contactId" },
    plans: { model: "paymentPlan", key: "contactId" },
  },
  category: {
    transactions: { model: "transaction", key: "categoryId" },
    invoices: { model: "invoice", key: "categoryId" },
  },
};

// Las FKs de prisma/migrations/…_init/migration.sql que tocan estos tests.
const FOREIGN_KEYS: (Link & {
  parent: FakeModel;
  onDelete: "restrict" | "setNull" | "cascade";
})[] = [
  { parent: "contact", model: "debt", key: "contactId", onDelete: "restrict" },
  {
    parent: "contact",
    model: "paymentPlan",
    key: "contactId",
    onDelete: "setNull",
  },
  {
    parent: "contact",
    model: "invoice",
    key: "contactId",
    onDelete: "setNull",
  },
  { parent: "invoice", model: "invoiceItem", key: "invoiceId", onDelete: "cascade" },
  { parent: "receipt", model: "receiptLink", key: "receiptId", onDelete: "cascade" },
  {
    parent: "invoicePayment",
    model: "receiptLink",
    key: "invoicePaymentId",
    onDelete: "cascade",
  },
];

interface QueryArgs {
  where?: Where;
  select?: Record<string, unknown>;
  include?: Record<string, unknown>;
  orderBy?: Record<string, "asc" | "desc">;
  data?: Row;
  _sum?: Record<string, boolean>;
}

export interface FakeDb {
  /** Cliente normal (con `$transaction`): el `prisma` de las acciones web. */
  db: Db;
  /** Transacción ya abierta (sin `$transaction`): el `ctx.db` del push móvil. */
  tx: Db;
  rows: Record<FakeModel, Row[]>;
  writes: string[];
  hooks: {
    /** Se llama antes de cada escritura: simular carreras o fallos. */
    beforeWrite?: (operation: string) => void;
  };
}

export function createFakeDb(
  seed: Partial<Record<FakeModel, Row[]>> = {}
): FakeDb {
  const rows = Object.fromEntries(
    MODELS.map((model) => [model, (seed[model] ?? []).map((row) => ({ ...row }))])
  ) as Record<FakeModel, Row[]>;
  const writes: string[] = [];
  const hooks: FakeDb["hooks"] = {};

  let sequence = 0;
  let clock = Date.UTC(2026, 11, 16);
  const now = () => new Date((clock += 1000));

  const matches = (model: FakeModel, row: Row, where: Where = {}): boolean =>
    Object.entries(where).every(([key, expected]) => {
      // Como Prisma: una condición `undefined` no filtra.
      if (expected === undefined) return true;
      if (key === "OR") {
        return (expected as Where[]).some((option) =>
          matches(model, row, option)
        );
      }
      const parent = PARENTS[model]?.[key];
      if (parent) {
        const related = rows[parent.model].find(
          (candidate) => candidate.id === row[parent.key]
        );
        return (
          related !== undefined &&
          matches(parent.model, related, expected as Where)
        );
      }
      if (isFilter(expected)) {
        if ("in" in expected) {
          return (expected.in as unknown[]).includes(row[key]);
        }
        if ("not" in expected) return row[key] !== expected.not;
        return false;
      }
      return row[key] === expected;
    });

  const delegate = (model: FakeModel) => {
    const find = (where?: Where, orderBy?: QueryArgs["orderBy"]) => {
      const found = rows[model].filter((row) => matches(model, row, where));
      const [order] = Object.entries(orderBy ?? {});
      if (!order) return found;
      const [key, direction] = order;
      return [...found].sort(
        (a, b) =>
          String(a[key]).localeCompare(String(b[key])) *
          (direction === "desc" ? -1 : 1)
      );
    };

    const project = (row: Row, { select, include }: QueryArgs): Row => {
      const result: Row = select
        ? Object.fromEntries(
            Object.keys(select)
              .filter((key) => select[key] === true)
              .map((key) => [key, row[key]])
          )
        : { ...row };
      for (const [key, wanted] of Object.entries(include ?? {})) {
        const nested = isFilter(wanted) ? (wanted as QueryArgs) : {};
        const parent = PARENTS[model]?.[key];
        const back = BACK_REFERENCES[model]?.[key];
        const related = parent
          ? rows[parent.model].find((r) => r.id === row[parent.key])
          : back
            ? rows[back.model].find((r) => r[back.key] === row.id)
            : undefined;
        const target = (parent ?? back)?.model;
        if (target) {
          result[key] = related
            ? (delegates[target] as Delegate).project(related, nested)
            : null;
        }
      }
      const counted = (select?._count ?? include?._count) as
        | { select: Record<string, boolean> }
        | undefined;
      if (counted) {
        result._count = Object.fromEntries(
          Object.keys(counted.select).map((relation) => {
            const child = CHILDREN[model]![relation];
            return [
              relation,
              rows[child.model].filter((c) => c[child.key] === row.id).length,
            ];
          })
        );
      }
      return result;
    };

    // El hook corre antes de escribir; la escritura se anota solo si acaba.
    const write = <T>(operation: string, run: () => T): T => {
      hooks.beforeWrite?.(`${model}.${operation}`);
      const result = run();
      writes.push(`${model}.${operation}`);
      return result;
    };

    const single = (where?: Where): Row => {
      const [row] = find(where);
      if (!row) {
        throw new Prisma.PrismaClientKnownRequestError("Record not found", {
          code: "P2025",
          clientVersion: "fake",
        });
      }
      return row;
    };

    return {
      project,
      findFirst: async (args: QueryArgs = {}) => {
        const [row] = find(args.where, args.orderBy);
        return row ? project(row, args) : null;
      },
      findMany: async (args: QueryArgs = {}) =>
        find(args.where, args.orderBy).map((row) => project(row, args)),
      // `deleteContact` cuenta las deudas del contacto DENTRO de la
      // transacción, con el bloqueo ya tomado.
      count: async ({ where }: QueryArgs = {}) => find(where).length,
      aggregate: async ({ where, _sum = {} }: QueryArgs) => {
        const found = find(where);
        return {
          _sum: Object.fromEntries(
            Object.keys(_sum).map((key) => [
              key,
              // Como Postgres: la suma de ninguna fila es null, no 0.
              found.length === 0
                ? null
                : found.reduce((total, row) => total + (row[key] as number), 0),
            ])
          ),
        };
      },
      create: async ({ data = {} }: QueryArgs) =>
        write("create", () => {
          const row = {
            ...created(data),
            id: data.id ?? `${model}-${++sequence}`,
            updatedAt: now(),
          };
          rows[model].push(row);
          return { ...row };
        }),
      createMany: async ({ data }: { data: Row[] }) =>
        write("createMany", () => {
          for (const item of data) {
            rows[model].push({
              ...created(item),
              id: item.id ?? `${model}-${++sequence}`,
              updatedAt: now(),
            });
          }
          return { count: data.length };
        }),
      update: async ({ where, data }: QueryArgs) =>
        write("update", () => {
          const row = single(where);
          Object.assign(row, changed(data), { updatedAt: now() });
          return { ...row };
        }),
      updateMany: async ({ where, data }: QueryArgs) =>
        write("updateMany", () => {
          const found = find(where);
          for (const row of found) {
            Object.assign(row, changed(data), { updatedAt: now() });
          }
          return { count: found.length };
        }),
      deleteMany: async ({ where }: QueryArgs = {}) =>
        write("deleteMany", () => {
          const found = find(where);
          for (const row of found) rows[model].splice(rows[model].indexOf(row), 1);
          return { count: found.length };
        }),
      delete: async ({ where }: QueryArgs) =>
        write("delete", () => {
          const row = single(where);
          const keys = FOREIGN_KEYS.filter((fk) => fk.parent === model);
          for (const fk of keys) {
            const referenced = rows[fk.model].some((c) => c[fk.key] === row.id);
            if (fk.onDelete === "restrict" && referenced) {
              throw new Prisma.PrismaClientKnownRequestError(
                "Foreign key constraint violated",
                { code: "P2003", clientVersion: "fake" }
              );
            }
          }
          for (const fk of keys) {
            const children = rows[fk.model].filter((c) => c[fk.key] === row.id);
            for (const child of children) {
              if (fk.onDelete === "cascade") {
                rows[fk.model].splice(rows[fk.model].indexOf(child), 1);
              } else {
                child[fk.key] = null;
              }
            }
          }
          rows[model].splice(rows[model].indexOf(row), 1);
          return { ...row };
        }),
    };
  };

  type Delegate = ReturnType<typeof delegate>;
  const delegates: Record<string, unknown> = Object.fromEntries(
    MODELS.map((model) => [model, delegate(model)])
  );

  const $transaction = async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
    const snapshot = MODELS.map((model) => rows[model].map((row) => ({ ...row })));
    const writesBefore = writes.length;
    try {
      return await fn(delegates);
    } catch (error) {
      // Rollback: se restauran las filas EN SU SITIO (los tests guardan
      // referencias a `fake.rows.contact`…).
      MODELS.forEach((model, index) => {
        rows[model].splice(0, rows[model].length, ...snapshot[index]);
      });
      writes.length = writesBefore;
      throw error;
    }
  };

  return {
    db: { ...delegates, $transaction } as unknown as Db,
    tx: delegates as unknown as Db,
    rows,
    writes,
    hooks,
  };
}
