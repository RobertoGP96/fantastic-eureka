// Schemas Zod compartidos por las server actions. Los montos llegan como
// texto del input y se convierten a unidades menores en la action (necesitan
// los decimales de la moneda), por eso aquí solo se valida la forma.
import { z } from "zod";
import { MAX_WIDGETS } from "@/lib/dashboard-prefs";
import { MAX_INVOICE_ITEMS } from "@/lib/invoices-core";
import {
  ACCOUNT_TYPES,
  CURRENCY_KINDS,
  DEBT_DIRECTIONS,
  DENOMINATION_KINDS,
  FREQUENCIES,
  PLAN_KINDS,
} from "@/lib/domain";

export const amountText = z
  .string()
  .trim()
  .min(1, "El monto es obligatorio")
  .regex(/^\d{1,13}([.,]\d{1,6})?$/, "Monto inválido");

export const idSchema = z.string().min(1);

// Fecha opcional. `null` y "" cuentan como ausente: `z.coerce.date()` a secas
// convertiría un null (p. ej. de un cliente móvil) en el 1 de enero de 1970.
const optionalDate = z.preprocess(
  (value) => (value === null || value === "" ? undefined : value),
  z.coerce.date().optional()
);

export const createAccountSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(60),
  type: z.enum(ACCOUNT_TYPES),
  currencyId: idSchema,
  initialAmount: amountText.optional(),
  groupId: idSchema.optional(),
  icon: z.string().max(40).optional(),
  // «Cuenta de control»: no cuenta en los totales generales.
  excludeFromTotals: z.boolean().optional(),
});

export const accountIconSchema = z.object({
  accountId: idSchema,
  icon: z.string().max(40).nullable(),
});

// La forma se valida aquí; las claves/duplicados/configs los depura
// normalizeDashboardPrefs y la propiedad de cuentas, monedas, deudas y
// mensualidades el servicio. OJO: z.object DESCARTA las claves que no estén
// en esta lista, así que un campo nuevo de gadget tiene que añadirse aquí o
// se pierde al guardar (desde la web y desde la app móvil).
export const dashboardPrefsSchema = z.object({
  sections: z
    .array(
      z.object({
        key: z.string().max(60),
        visible: z.boolean(),
      })
    )
    .max(40),
  widgets: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        type: z.string().max(30),
        size: z.string().max(10).optional(),
        accountId: idSchema.max(40).optional(),
        showMovements: z.boolean().optional(),
        showDenominations: z.boolean().optional(),
        fromCurrencyId: idSchema.max(40).optional(),
        toCurrencyId: idSchema.max(40).optional(),
        // Lista abierta a propósito: normalizeDashboardPrefs deja solo los
        // códigos conocidos, sin rechazar las preferencias enteras.
        rateCodes: z.array(z.string().max(20)).max(40).optional(),
        variant: z.string().max(20).optional(),
        metric: z.string().max(20).optional(),
        defaultPeriod: z.string().max(20).optional(),
        title: z.string().trim().max(40).optional(),
        showTabs: z.boolean().optional(),
        showDelta: z.boolean().optional(),
        showIncome: z.boolean().optional(),
        showExpense: z.boolean().optional(),
        showNet: z.boolean().optional(),
        debtDirection: z.string().max(20).optional(),
        planKind: z.string().max(20).optional(),
        // Cualquier número: normalizeDashboardPrefs deja solo 0, 3 o 5 (el
        // resto pasa a 3), como promete el contrato móvil. Con un rango aquí,
        // un valor fuera rechazaba las preferencias enteras.
        rows: z.number().optional(),
        debtId: idSchema.max(40).optional(),
        planId: idSchema.max(40).optional(),
      })
    )
    .max(MAX_WIDGETS)
    .default([]),
  accountIds: z.array(idSchema.max(40)).max(100).nullable().default(null),
});

export const updateProfileSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(60),
  email: z.string().trim().toLowerCase().email("Correo inválido").max(120),
});

export const updatePasswordSchema = z
  .object({
    current: z.string().min(1, "Indica tu contraseña actual"),
    next: z
      .string()
      .min(8, "La nueva contraseña debe tener al menos 8 caracteres")
      .max(100),
    confirm: z.string(),
  })
  .refine((data) => data.next === data.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });

export const groupSchema = z.object({
  name: z.string().trim().min(1, "El nombre es obligatorio").max(40),
});

export const renameGroupSchema = groupSchema.extend({ id: idSchema });

export const assignGroupSchema = z.object({
  accountId: idSchema,
  groupId: idSchema.nullable(),
});

export const updateAccountSchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1).max(60),
  archived: z.boolean().optional(),
  excludeFromTotals: z.boolean().optional(),
});

// Desglose de denominaciones de un movimiento (cuentas CASH_BOX): solo
// cantidades positivas; la suma debe igualar el monto (validado en la action).
export const txDenominationLines = z
  .array(
    z.object({
      denominationId: idSchema,
      quantity: z.number().int().min(1).max(1_000_000),
    })
  )
  .max(100);

export const incomeExpenseSchema = z.object({
  kind: z.enum(["INCOME", "EXPENSE"]),
  accountId: idSchema,
  amount: amountText,
  // Operación multi-moneda: el monto viene en otra divisa y se convierte a la
  // de la cuenta con la tasa indicada (la definida, prellenada, u otra manual).
  amountCurrencyId: idSchema.optional(),
  rate: amountText.optional(),
  // AMOUNT_TO_ACCOUNT: X de la cuenta por 1 del monto; ACCOUNT_TO_AMOUNT: al revés.
  rateDirection: z.enum(["AMOUNT_TO_ACCOUNT", "ACCOUNT_TO_AMOUNT"]).optional(),
  categoryId: idSchema.optional(),
  note: z.string().trim().max(200).optional(),
  occurredAt: optionalDate,
  // Desglose en la moneda de la cuenta (si la cuenta es CASH_BOX)
  denominationLines: txDenominationLines.optional(),
});

// Editar un movimiento ya registrado (INCOME/EXPENSE/TRANSFER; los
// ADJUSTMENT quedan fuera). Los montos van en la moneda de cada lado y el
// desglose de denominaciones REEMPLAZA al anterior (validado en la action).
export const updateTransactionSchema = z.object({
  id: idSchema,
  amount: amountText,
  // TRANSFER entre monedas: monto recibido. INCOME/EXPENSE multi-moneda:
  // monto original en la divisa de la operación.
  counterAmount: amountText.optional(),
  categoryId: idSchema.nullable().optional(),
  note: z.string().trim().max(200).optional(),
  occurredAt: z.coerce.date(),
  denominationLines: txDenominationLines.optional(),
  counterDenominationLines: txDenominationLines.optional(),
});

export const transferSchema = z.object({
  accountId: idSchema,
  counterAccountId: idSchema,
  amount: amountText,
  counterAmount: amountText.optional(),
  note: z.string().trim().max(200).optional(),
  occurredAt: optionalDate,
  // Desglose de salida (origen CASH_BOX) y de entrada (destino CASH_BOX)
  denominationLines: txDenominationLines.optional(),
  counterDenominationLines: txDenominationLines.optional(),
});

export const cashCountSchema = z.object({
  accountId: idSchema,
  note: z.string().trim().max(200).optional(),
  createAdjustment: z.boolean(),
  lines: z
    .array(
      z.object({
        denominationId: idSchema,
        quantity: z.number().int().min(0).max(1_000_000),
      })
    )
    .min(1),
});

export const exchangeRateSchema = z.object({
  fromCurrencyId: idSchema,
  toCurrencyId: idSchema,
  rate: amountText,
  effectiveAt: optionalDate,
});

export const categorySchema = z.object({
  name: z.string().trim().min(1).max(40),
  kind: z.enum(["EXPENSE", "INCOME"]),
});

export const renameCategorySchema = z.object({
  id: idSchema,
  name: z.string().trim().min(1, "El nombre es obligatorio").max(40),
});

// Texto opcional de contacto: "" y null cuentan como «sin dato» (se guarda
// null). En una edición, `undefined` = no tocar ese campo.
// Los límites llevan mensaje propio: el servicio devuelve tal cual el primer
// error y a la API móvil le llegaba el texto en inglés de Zod (los campos de
// la web ya cortan con maxLength).
const optionalContactText = (max: number, message: string) =>
  z.string().trim().max(max, message).nullish();

export const contactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "El nombre es obligatorio")
    .max(60, "El nombre admite hasta 60 caracteres"),
  phone: optionalContactText(30, "El teléfono admite hasta 30 caracteres"),
  note: optionalContactText(200, "La nota admite hasta 200 caracteres"),
});

export const updateContactSchema = contactSchema.extend({ id: idSchema });

// Fusionar: las deudas y mensualidades de `sourceId` pasan a `targetId` y
// el contacto origen se elimina.
export const mergeContactsSchema = z
  .object({ sourceId: idSchema, targetId: idSchema })
  .refine((data) => data.sourceId !== data.targetId, {
    message: "Elige dos contactos distintos",
  });

export const createDebtSchema = z.object({
  contactId: idSchema.optional(),
  contactName: z.string().trim().min(1).max(60).optional(),
  direction: z.enum(DEBT_DIRECTIONS),
  description: z.string().trim().min(1).max(120),
  total: amountText,
  currencyId: idSchema,
  // Cuenta preferida para los abonos (opcional, misma moneda)
  accountId: idSchema.optional(),
  // Plan de cuotas opcional al crear la deuda
  frequency: z.enum(FREQUENCIES).optional(),
  installmentAmount: amountText.optional(),
  firstDueAt: optionalDate,
});

export const createPlanSchema = z.object({
  debtId: idSchema.optional(),
  contactId: idSchema.optional(),
  // Contacto NUEVO por nombre (como en createDebtSchema): se crea dentro de
  // la misma transacción que el plan. Si viene `contactId`, gana ese.
  contactName: z.string().trim().min(1).max(60).optional(),
  kind: z.enum(PLAN_KINDS),
  description: z.string().trim().min(1).max(120),
  currencyId: idSchema,
  // Cuenta preferida para las cuotas (opcional, misma moneda)
  accountId: idSchema.optional(),
  amount: amountText,
  frequency: z.enum(FREQUENCIES),
  firstDueAt: z.coerce.date(),
  endAt: optionalDate,
});

// Editar la cuenta vinculada tras crear: null la desvincula.
export const setDebtAccountSchema = z.object({
  debtId: idSchema,
  accountId: idSchema.nullable(),
});

export const setPlanAccountSchema = z.object({
  planId: idSchema,
  accountId: idSchema.nullable(),
});

export const settleInstallmentSchema = z.object({
  installmentId: idSchema,
  accountId: idSchema,
  amount: amountText.optional(),
  note: z.string().trim().max(200).optional(),
});

export const debtPaymentSchema = z.object({
  debtId: idSchema,
  accountId: idSchema,
  amount: amountText,
  note: z.string().trim().max(200).optional(),
});

// Campos de una factura, iguales al crear y al editar (la edición manda el
// formulario entero: un opcional ausente se guarda como «sin dato»).
const invoiceItem = z.object({
  description: z
    .string()
    .trim()
    .min(1, "Describe cada gasto de la factura")
    .max(120, "La descripción de un gasto admite hasta 120 caracteres"),
  // En la moneda de la factura.
  amount: amountText,
});

const invoiceFields = {
  direction: z.enum(DEBT_DIRECTIONS),
  description: z
    .string()
    .trim()
    .min(1, "Indica el concepto")
    .max(120, "El concepto admite hasta 120 caracteres"),
  number: z
    .string()
    .trim()
    .max(40, "El número admite hasta 40 caracteres")
    .nullish(),
  // Contacto por id o por NOMBRE (nuevo), como en createDebtSchema.
  contactId: idSchema.nullish(),
  contactName: z.string().trim().min(1).max(60).optional(),
  categoryId: idSchema.nullish(),
  currencyId: idSchema,
  // Obligatorio sin desglose (lo comprueba el servicio); con desglose se
  // ignora: el total es la suma de `items`.
  total: amountText.optional(),
  // Al editar: ausente = conservar el desglose; [] o null = quitarlo.
  items: z
    .array(invoiceItem)
    .max(
      MAX_INVOICE_ITEMS,
      `Una factura admite hasta ${MAX_INVOICE_ITEMS} gastos`
    )
    .nullish(),
  issuedAt: optionalDate,
  dueAt: optionalDate,
  // Cuenta habitual; puede estar en otra moneda que la factura.
  accountId: idSchema.nullish(),
  note: z
    .string()
    .trim()
    .max(200, "La nota admite hasta 200 caracteres")
    .nullish(),
};

export const createInvoiceSchema = z.object(invoiceFields);

export const updateInvoiceSchema = z.object({ id: idSchema, ...invoiceFields });

// Anular (cancelled: true) o reactivar una factura. Valor explícito y no un
// interruptor: repetir la operación (push móvil) no la deshace.
export const setInvoiceCancelledSchema = z.object({
  invoiceId: idSchema,
  cancelled: z.boolean(),
});

export const payInvoiceSchema = z.object({
  invoiceId: idSchema,
  accountId: idSchema,
  // En la moneda de la FACTURA; si la cuenta usa otra, se convierte con `rate`.
  amount: amountText,
  rate: amountText.optional(),
  rateDirection: z.enum(["AMOUNT_TO_ACCOUNT", "ACCOUNT_TO_AMOUNT"]).optional(),
  note: z.string().trim().max(200).optional(),
  occurredAt: optionalDate,
  // Desglose en la moneda de la cuenta (cuentas CASH_BOX).
  denominationLines: txDenominationLines.optional(),
});

const receiptFields = {
  reference: z
    .string()
    .trim()
    .max(80, "La referencia admite hasta 80 caracteres")
    .nullish(),
  note: z
    .string()
    .trim()
    .max(200, "La nota admite hasta 200 caracteres")
    .nullish(),
  issuedAt: optionalDate,
};

// A qué se vincula un comprobante desde fuera. El vínculo con un pago sin
// movimiento solo lo crea payInvoiceWithReceipt.
const receiptTarget = z.object({
  kind: z.enum(["invoice", "transaction"]),
  id: idSchema,
});

export const createReceiptSchema = z.object({
  ...receiptFields,
  target: receiptTarget.nullish(),
});

export const updateReceiptSchema = z.object({ id: idSchema, ...receiptFields });

export const linkReceiptSchema = z.object({
  receiptId: idSchema,
  target: receiptTarget,
});

// Pago sin movimiento: con un comprobante guardado (`receiptId`) o uno nuevo.
export const payInvoiceWithReceiptSchema = z.object({
  invoiceId: idSchema,
  // En la moneda de la factura.
  amount: amountText,
  paidAt: optionalDate,
  receiptId: idSchema.nullish(),
  receipt: z.object(receiptFields).nullish(),
});

export const currencySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{2,6}$/, "Código de 2 a 6 letras (ej. USD)"),
  name: z.string().trim().min(1, "El nombre es obligatorio").max(60),
  symbol: z.string().trim().min(1, "El símbolo es obligatorio").max(4),
  decimalPlaces: z.number().int().min(0).max(4),
  kind: z.enum(CURRENCY_KINDS).default("CASH"),
});

export const setCurrencyKindSchema = z.object({
  id: idSchema,
  kind: z.enum(CURRENCY_KINDS),
});

export const denominationSchema = z.object({
  currencyId: idSchema,
  value: amountText,
  kind: z.enum(DENOMINATION_KINDS),
});

export const updateDenominationSchema = z.object({
  id: idSchema,
  value: amountText,
  kind: z.enum(DENOMINATION_KINDS),
});

export const registerSchema = z
  .object({
    name: z.string().trim().min(1, "El nombre es obligatorio").max(60),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email("Correo inválido")
      .max(120),
    password: z
      .string()
      .min(8, "La contraseña debe tener al menos 8 caracteres")
      .max(100),
    confirm: z.string(),
  })
  .refine((data) => data.password === data.confirm, {
    message: "Las contraseñas no coinciden",
    path: ["confirm"],
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Correo inválido"),
  password: z.string().min(1, "La contraseña es obligatoria"),
});

export type ActionResult<T = undefined> =
  | { success: true; data: T }
  // `retryable`: el fallo fue de infraestructura (conexión/pool/timeout), no
  // un rechazo de negocio. Lo marca `unexpectedFailure` y lo usa el push móvil.
  | { success: false; error: string; retryable?: boolean };

/**
 * Error de negocio lanzado DENTRO de un $transaction para abortarlo y
 * devolver el mensaje al UI (las validaciones de saldo se releen ahí dentro).
 */
export class ActionError extends Error {}
