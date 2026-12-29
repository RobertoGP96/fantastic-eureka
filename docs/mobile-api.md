# API móvil de Changebox (`/api/mobile/v1`)

Contrato entre esta web y la app Android (`D:\Projects\changebox`). La app
funciona offline contra su base local (Room) y usa esta API para iniciar
sesión y sincronizar: **push** de las operaciones que hizo sin red y **pull**
de lo que cambió en el servidor.

La API **no tiene reglas propias**: cada operación llama al mismo servicio
(`src/lib/services/*-service.ts`) que la server action equivalente de la
web. Lo que la web rechaza, la API lo rechaza con el mismo mensaje.

## Puesta en marcha

1. Aplicar la migración `20260922120000_mobile_sync` con `pnpm db:deploy`
   (nunca `migrate dev` contra Neon). Es aditiva e idempotente: añade
   `updatedAt` a las tablas de datos y crea `SyncTombstone` y
   `SyncOperation`. La web sigue funcionando igual.
2. Desplegar. Las rutas `/api/mobile/*` no pasan por el middleware de
   cookie: autentican con token Bearer.

## Convenciones

- Cuerpo y respuesta en JSON. Éxito: `{ "ok": true, "data": … }`. Fallo:
  `{ "ok": false, "error": "mensaje en español" }`.
- **401 = sesión no válida**, siempre. La app pasa a "sesión caducada" y
  conserva sus datos locales.
- Autenticación: `Authorization: Bearer <token>` salvo en login/registro.
- Fechas ISO 8601 en UTC. Montos: enteros en unidades menores. Tasas:
  enteros ×10 000. Nunca decimales.
- Ningún recurso incluye `userId`: la app es de un solo usuario.

## Autenticación

| Método y ruta | Cuerpo | Respuesta `data` |
|---|---|---|
| `POST /auth/login` | `{ email, password }` | `{ token, expiresAt, user }` (401 si las credenciales no valen) |
| `POST /auth/register` | `{ name, email, password, confirm }` | `{ token, expiresAt, user }` con 201. El usuario nace con las monedas, denominaciones y categorías por defecto |
| `POST /auth/logout` | — | `null` (idempotente) |
| `GET /me` | — | `{ user }` |

`user` = `{ id, name, email }`. El token es opaco. En la base se guarda su
SHA-256 en la tabla `Session`, la misma que usa la cookie web. La sesión
dura 30 días y **se renueva sola** a 30 días cuando le quedan menos de 15 y
se usa.

## Pull — `GET /sync/pull?cursor=<ISO>`

```json
{
  "nextCursor": "2026-09-22T12:00:00.000Z",
  "full": false,
  "resync": false,
  "user": { "id": "…", "name": "…", "email": "…", "dashboardPrefs": "…", "updatedAt": "…" },
  "collections": {
    "currencies": [], "denominations": [], "accountGroups": [], "accounts": [],
    "categories": [], "transactions": [], "exchangeRates": [], "cashCounts": [],
    "contacts": [], "debts": [], "paymentPlans": [], "installments": [],
    "debtPayments": [], "invoices": [], "invoicePayments": [],
    "receipts": [], "receiptLinks": []
  },
  "tombstones": [{ "collection": "account", "rowId": "…", "deletedAt": "…" }]
}
```

- **Sin cursor** es un pull completo: todas las filas del usuario y sin
  lápidas (`full: true`).
- Con cursor llegan las filas con `updatedAt` posterior al cursor menos 60 s.
  El solape cubre transacciones que confirmaron tarde, así que puede repetir
  filas: el cliente hace **upsert por id**.
- `resync: true` llega si el cursor es inválido, tiene más de 60 días o está
  en el futuro. Entonces el pull es completo y el cliente debe **descartar
  sus datos sincronizados** y aplicar este como nuevo. Las operaciones
  pendientes del outbox se conservan y se reenvían.
- `user` es `null` si el perfil no cambió desde el cursor.
- Cada movimiento de `transactions` trae su desglose en
  `denominationLines: [{ id, accountId, denominationId, quantity }]`. Cada
  arqueo de `cashCounts` trae sus `lines`. El cliente **reemplaza entero** el
  desglose o las líneas de esa fila.
- Los campos de cada fila son los de `prisma/schema.prisma`, sin `userId`.
- Una cuenta con `excludeFromTotals: true` es «de control»: el cliente debe
  dejarla fuera del saldo total y de los ingresos y gastos generales (sus
  propios saldo e historial no cambian).
- Guardar `nextCursor` solo después de aplicar el pull entero en una
  transacción local.

### Lápidas

Solo se anotan los borrados **raíz**: `account`, `accountGroup`, `category`,
`denomination`, `transaction`, `debt`, `paymentPlan`, `contact`, `invoice` y
`receipt`; además `invoicePayment` (un pago sin movimiento, quitado aparte) y
`receiptLink` (un vínculo quitado a mano).
Al aplicar
una lápida el cliente borra la fila, y los hijos caen por las **mismas
cascadas** que en el servidor:

- cuenta → sus movimientos (de ambos lados), arqueos, abonos y pagos de
  facturas;
- deuda → sus abonos, planes y cuotas;
- plan → sus cuotas;
- movimiento → su desglose, su abono, su pago de factura y sus vínculos con
  comprobantes. La cuota vinculada conserva su estado y solo pierde el vínculo;
- grupo → las cuentas quedan sin grupo;
- contacto → no arrastra nada (ver abajo);
- factura → sus pagos (`invoicePayments`) y sus vínculos con comprobantes. Los
  movimientos y los comprobantes se conservan;
- pago de factura → sus vínculos con comprobantes;
- comprobante → sus vínculos (`receiptLinks`).

**Orden al aplicar un pull:** primero `collections`, después `tombstones`.

Un cliente que no conozca la colección de una lápida debe **ignorarla**. La
app Android ya lo hace (`PullApplier.applyTombstone`).

#### Lápida `contact`

Un contacto solo se borra de dos formas: `contact.delete`, que el servidor
rechaza mientras tenga deudas, o `contact.merge`, que antes pasa sus deudas y
mensualidades a otro contacto. En los dos casos el servidor **reescribe
primero** las filas que lo referencian, en la misma transacción que la
lápida:

- al eliminar, sus mensualidades y facturas quedan con `contactId: null`;
- al fusionar, sus deudas, mensualidades y facturas pasan al `contactId` del destino.

Esas filas llegan con `updatedAt` nuevo en el **mismo pull** que la lápida.
El cliente debe aplicar antes las filas (contactos → deudas → planes) y
después las lápidas, que es el orden que ya sigue la app. Importa porque en
Room `debts.contactId` y `payment_plans.contactId` son FK `RESTRICT` (en el
servidor la del plan es `SET NULL`): borrar el contacto local con un plan
todavía apuntándole haría fallar la transacción del pull.

Una versión instalada que aún no trate `contact` conserva el contacto
borrado hasta un `resync`. Si mientras tanto crea offline una deuda o una
mensualidad para él, el push la rechaza con "Contacto no válido".

## Push — `POST /sync/push`

```json
{
  "ops": [
    {
      "opId": "3f2b…",
      "type": "account.create",
      "payload": { "name": "Caja", "type": "CASH_BOX", "currencyId": "…" },
      "ids": { "id": "…", "initialTransactionId": "…" }
    }
  ]
}
```

Respuesta: `{ "results": [{ "opId", "status", "error?", "data?" }] }`, en
el mismo orden.

- Como máximo 200 operaciones por petición. Se aplican **en orden**.
- `opId`: id único que genera el cliente al encolar, de 8 a 64 caracteres
  `[A-Za-z0-9_-]`. Es la clave de idempotencia.
- `status`:
  - `applied`: la operación se aplicó.
  - `duplicate`: ese `opId` ya se procesó. Si se rechazó, viene su `error`.
    Sirve para reintentar tras un corte sin duplicar nada.
  - `rejected`: fallo de negocio (mensaje de la web). No se aplicó **nada**
    de esa operación y no se reintenta. OJO: el pull incremental NO revierte
    por sí solo el cambio optimista (una operación rechazada no toca ninguna
    fila del servidor, así que no hay `updatedAt` nuevo que entregar): el
    cliente debe deshacer su cambio local o pedir un pull completo
    (`resync`).
- Si falla la infraestructura (conexión, pool, timeout, deadlock), llega
  `rejected` con "No se pudo aplicar la operación; se reintentará". En ese
  caso el `opId` **no** se registra y el cliente debe reintentarlo. Además
  el lote **se corta ahí**: las operaciones posteriores NO vienen en
  `results` y el cliente las reenvía en el siguiente push (un `opId` ausente
  de la respuesta = pendiente).
- Un rechazo de negocio no detiene el lote. Las operaciones que dependían
  de la rechazada fallan con su propio mensaje.
- Tras un push, el cliente hace **siempre** un pull.

### Ids generados en el cliente

Una fila creada offline ya tiene id en el móvil. `ids` le dice al servidor
qué id usar para cada fila que crea la operación. Así el pull devuelve esas
filas con el mismo id y el móvil no las duplica. Formato: UUID o cuid, de 8
a 64 caracteres `[A-Za-z0-9_-]`.

Hay filas que el servidor crea con id propio y que el cliente **no** debe
crear offline: las esperará del pull.

- Las denominaciones básicas que siembra `currency.create`.
- Los movimientos que generan las cuotas y abonos si no se manda su id.

### Catálogo de operaciones

`payload` es exactamente lo que recibe la server action web: el esquema Zod
de `src/lib/schemas.ts` indicado. Cuando el esquema es `idSchema`, el
payload es **el id como cadena**, no un objeto.

| `type` | Esquema del payload | `ids` que acepta |
|---|---|---|
| `account.create` | `createAccountSchema` (`excludeFromTotals` opcional, por defecto `false`) | `id`, `initialTransactionId` (movimiento de saldo inicial, si el monto no es 0) |
| `account.update` | `updateAccountSchema` (`archived` y `excludeFromTotals` opcionales: omitidos no cambian) | — |
| `account.setIcon` | `accountIconSchema` | — |
| `account.delete` | `idSchema` | — |
| `group.create` | `groupSchema` | `id` |
| `group.rename` | `renameGroupSchema` | — |
| `group.delete` | `idSchema` | — |
| `group.assign` | `assignGroupSchema` | — |
| `category.create` | `categorySchema` | `id` |
| `category.rename` | `renameCategorySchema` | — |
| `category.toggle` | `idSchema` | — |
| `category.delete` | `idSchema` | — |
| `currency.create` | `currencySchema` | `id` (las denominaciones básicas llegan por pull) |
| `currency.toggle` | `idSchema` | — |
| `currency.setKind` | `setCurrencyKindSchema` | — |
| `currency.setBase` | `idSchema` | — |
| `denomination.create` | `denominationSchema` | `id` |
| `denomination.update` | `updateDenominationSchema` | — |
| `denomination.toggle` | `idSchema` | — |
| `denomination.delete` | `idSchema` | — |
| `rate.create` | `exchangeRateSchema` | `id` |
| `tx.incomeExpense` | `incomeExpenseSchema` | `id` |
| `tx.transfer` | `transferSchema` | `id` |
| `tx.update` | `updateTransactionSchema` | — |
| `tx.delete` | `idSchema` | — |
| `cashCount.create` | `cashCountSchema` | `id`, `adjustmentTransactionId` (si se registra ajuste) |
| `contact.create` | `contactSchema` | `id` |
| `contact.update` | `updateContactSchema` | — |
| `contact.delete` | `idSchema` | — |
| `contact.merge` | `mergeContactsSchema` | — |
| `debt.create` | `createDebtSchema` | `id`, `contactId` (si crea contacto), `planId`, `installmentId` (si trae plan) |
| `debt.setAccount` | `setDebtAccountSchema` | — |
| `debt.payment` | `debtPaymentSchema` | `id` (abono), `transactionId` |
| `debt.delete` | `idSchema` | — |
| `plan.create` | `createPlanSchema` | `id`, `installmentId` (primera cuota), `contactId` (si crea contacto por `contactName`) |
| `plan.setAccount` | `setPlanAccountSchema` | — |
| `plan.settle` | `settleInstallmentSchema` | `transactionId`, `debtPaymentId`, `nextInstallmentId` |
| `plan.skip` | `idSchema` | `nextInstallmentId` |
| `plan.deactivate` | `idSchema` | — |
| `plan.delete` | `idSchema` | — |
| `invoice.create` | `createInvoiceSchema` | `id`, `contactId` (si crea contacto por `contactName`) |
| `invoice.update` | `updateInvoiceSchema` | — |
| `invoice.pay` | `payInvoiceSchema` | `id` (pago), `transactionId` |
| `invoice.setCancelled` | `setInvoiceCancelledSchema` | — |
| `invoice.delete` | `idSchema` | — |
| `invoice.payWithReceipt` | `payInvoiceWithReceiptSchema` | `id` (pago), `receiptId` (si crea comprobante), `linkId` |
| `invoice.removePayment` | `idSchema` (pago) | — |
| `receipt.create` | `createReceiptSchema` | `id`, `linkId` (si lleva `target`) |
| `receipt.update` | `updateReceiptSchema` | — |
| `receipt.link` | `linkReceiptSchema` | `id` (vínculo) |
| `receipt.unlink` | `idSchema` (vínculo) | — |
| `receipt.delete` | `idSchema` | — |
| `dashboard.savePrefs` | `dashboardPrefsSchema` | — |
| `profile.update` | `updateProfileSchema` | — |

`nextInstallmentId` solo se usa si la siguiente cuota es nueva. Si ya
existía, conserva su id.

### Preferencias de Inicio

`dashboard.savePrefs` recibe el objeto entero (`sections`, `widgets`,
`accountIds`) y **reemplaza** lo guardado. Es el mismo JSON que el pull
entrega serializado en `user.dashboardPrefs`. La fuente de verdad de tipos,
valores y defaults es `src/lib/dashboard-prefs.ts`.

Cada gadget de `widgets` (máximo 12) lleva `id`, `type`, `size` opcional
(`sm` | `md` | `lg`) y las claves de configuración de su tipo:

| `type` | Claves de configuración |
|---|---|
| `accountCard` | `accountId` (obligatoria), `showMovements`, `showDenominations` |
| `currencyTotals` | — |
| `ratePair` | `fromCurrencyId`, `toCurrencyId` (obligatorias y distintas) |
| `eltoqueRates` | `rateCodes`: lista de `USD`, `EUR`, `CLA`, `ZELLE`, `CAD`, `MXN`, `USDT_TRC20`, `BTC`, `TRX` (sin ella, `USD`, `EUR` y `CLA`) |
| `incomeCard` | `accountId` (sin ella, todas las cuentas), `variant`, `metric`, `defaultPeriod`, `title`, `showTabs`, `showDelta`, `showIncome`, `showExpense`, `showNet` |
| `activityMap` | — |
| `debtsSummary` | `debtDirection`: `all` \| `receivable` \| `payable` (por defecto `all`); `rows`: `0` \| `3` \| `5` (por defecto `3`; `0` = solo totales) |
| `debtCard` | `debtId` (obligatoria) |
| `plansSummary` | `planKind`: `all` \| `pay` \| `collect` (por defecto `all`); `rows`: `0` \| `3` \| `5` (por defecto `3`) |
| `planCard` | `planId` (obligatoria) |

- `rows` es un **número**, no una cadena. Un valor que no sea 0, 3 o 5 se
  guarda como 3; un `debtDirection` o `planKind` desconocido, como `all`.
- `eltoqueRates` muestra tasas informativas de elTOQUE. Los códigos
  desconocidos de `rateCodes` se ignoran; si no queda ninguno, el gadget se
  descarta. Los valores **no viajan en el pull**: los pide el servidor web con
  su propia clave.
- Un gadget sin su clave obligatoria, o cuyo `accountId`, moneda, `debtId` o
  `planId` no es del usuario (o ya no existe), se **descarta en silencio**:
  la operación responde bien y el gadget no queda guardado. Una deuda saldada
  o una mensualidad finalizada sí se conservan.
- Las claves que el esquema no conoce se eliminan al validar, y un `type`
  desconocido descarta el gadget. Por eso **un cliente que no conozca un tipo
  no debe reenviar su propia copia de `widgets`**: borraría los gadgets que
  el usuario añadió desde la web. Si no entiende alguno, debe conservarlo tal
  cual llegó en el pull y devolverlo intacto.

**Fuera del push, a propósito:** compartir una cuenta y cambiar la
contraseña. Necesitan respuesta del servidor en el momento y no tiene
sentido encolarlas offline. Tendrán endpoints directos.

### Contactos

Un contacto nace con `contact.create` o dentro de `debt.create` /
`plan.create`. Estas dos aceptan el contacto de dos maneras: `contactId` (uno
que ya existe; si no es del usuario, "Contacto no válido") o `contactName`
(por nombre; si vienen los dos manda `contactId`). En `debt.create` el
contacto es obligatorio; en `plan.create`, opcional.

- **Nombre repetido.** La base no impone nombres únicos. El servidor compara
  el nombre sin mayúsculas, acentos ni espacios de más, pero **conservando la
  «ñ»** («Peña» y «Pena» son dos contactos). Cuando la operación llega **sin
  id de contacto** (el caso de la web), rechaza un `contact.create` repetido
  con "Ya existe un contacto con ese nombre", y en `debt.create` /
  `plan.create` con `contactName` reutiliza el contacto que ya se llama así.
  **Nada de eso se aplica cuando trae el id del contacto** (`ids.id` en
  `contact.create`, `ids.contactId` en las otras dos): el servidor crea la
  fila con ese id aunque el nombre exista. La app debe mandar siempre ese id
  para reencontrar en el pull el contacto que ya guardó en local. Los
  duplicados se arreglan con `contact.merge`.
- `contact.create` devuelve `data: { id, name }`. Límites: nombre 60
  caracteres, teléfono 30, nota 200.
- `contact.update` es **parcial**: `name` es obligatorio; un `phone` o un
  `note` **ausente** no se toca, y `""` o `null` lo deja sin dato. Cambiar el
  nombre al de otro contacto se rechaza con "Ya existe un contacto con ese
  nombre" (corregir solo mayúsculas o acentos del propio nombre siempre se
  admite).
- `contact.delete` (payload: el id a secas) se rechaza si el contacto tiene
  alguna deuda, abierta o cerrada: "Tiene N deuda(s) registrada(s);
  elimínalas o fusiona el contacto con otro". Sus mensualidades no se
  borran: quedan sin contacto.
- `contact.merge` recibe `{ sourceId, targetId }` (iguales: "Elige dos
  contactos distintos"). Las deudas y mensualidades del origen pasan al
  destino; el destino conserva su teléfono (hereda el del origen solo si no
  tenía) y las dos notas se juntan (la del destino primero, máximo 200
  caracteres); el origen se borra y deja su lápida. Devuelve
  `data: { id, sourceId, movedDebts, movedPlans }`, con `id` = el destino.

### Facturas

Una factura (`invoices`) es algo por pagar (`direction: "PAYABLE"`) o por
cobrar (`"RECEIVABLE"`). **No es dinero movido**: crearla, editarla, anularla
o eliminarla no cambia ningún saldo. Solo lo hacen sus pagos
(`invoicePayments`), cada uno con su movimiento. La app Android actual no
trata estas colecciones y las ignora.

- `status` es `OPEN`, `PAID` o `CANCELLED`. «Vencida» (`dueAt` pasado) y
  «pagada en parte» se derivan: pendiente = `totalMinor` − Σ
  `invoicePayments.amountMinor`.
- `invoicePayments.amountMinor` va en la moneda de la **factura**. Si se pagó
  desde una cuenta en otra moneda coincide con el `counterAmountMinor` del
  movimiento. `transactionId` es `null` en un pago hecho solo con
  comprobante (ver abajo).
- `invoice.pay` crea el gasto o el ingreso con las reglas de
  `tx.incomeExpense` (tasa si la cuenta usa otra moneda, desglose si es
  `CASH_BOX`). `amount` va en la moneda de la factura y no puede superar lo
  pendiente. No se comprueba el saldo de la cuenta.
- **Desglose.** Una factura puede reunir varios gastos. Viajan DENTRO de su
  fila del pull, `items: [{ id, position, description, amountMinor }]` (vacío
  si es de un solo monto), sin lápidas propias: el cliente reemplaza la lista
  entera. No son movimientos: el pago crea uno solo.
- `invoice.create` e `invoice.update` aceptan `items: [{ description, amount }]`
  (100 como mucho, `amount` en texto como `total`). Con gastos, `totalMinor` es
  su suma y el `total` enviado se ignora; sin ellos, `total` es obligatorio. En
  `invoice.update`, `items` ausente **conserva** el desglose (y se rechaza un
  `total` distinto de su suma), y `[]` o `null` lo quita.
- `invoice.update` **reemplaza todos los campos**: un opcional ausente queda
  sin dato (salvo `items`, ver arriba). Con pagos no cambian `direction` ni `currencyId`, y el total no
  baja de lo pagado. Para un contacto nuevo, crearlo antes con
  `contact.create` y mandar `contactId`: esta operación no acepta ids.
- `invoice.setCancelled` recibe el valor final (`cancelled: true | false`), así
  que repetirla no la deshace. Una factura pagada no se anula.
- `tx.update` y `tx.delete` sobre un movimiento que pagó una factura ajustan
  o borran su pago y recalculan el `status` de la factura. `account.delete`
  hace lo mismo con todos los de la cuenta. La factura llega en el siguiente
  pull; el pago borrado cae por la lápida del movimiento o de la cuenta.
- `category.delete` se rechaza si la categoría tiene facturas.

### Comprobantes

Un comprobante (`receipts`) es una foto, un PDF o una referencia de pago. Cada
fila de `receiptLinks` lo vincula a UNA cosa: `invoiceId`, `transactionId` o
`invoicePaymentId`. Sin vínculos, está guardado sin asignar. La app Android
actual no trata estas colecciones y las ignora.

- **Los archivos no se sincronizan.** `receipts` trae `fileName`, `fileType` y
  `fileSize`, pero no el archivo ni su clave, y el push tampoco los transporta:
  `receipt.create` exige `reference`, y `receipt.delete` se rechaza si el
  comprobante tiene archivo (se elimina desde la web).
- `invoice.payWithReceipt` da por pagada la factura, entera o en parte, **sin
  crear movimiento**: ningún saldo cambia. Lleva `receiptId` (uno guardado) o
  `receipt: { reference, note, issuedAt }` (uno nuevo). El vínculo usa
  `invoicePaymentId`.
- Mientras un comprobante sea la prueba de un pago así, `receipt.delete` y
  `receipt.unlink` se rechazan. Antes hay que quitar el pago con
  `invoice.removePayment`, que reabre la factura y conserva el comprobante. Un
  pago con movimiento no se quita por ahí: se elimina el movimiento.
- `receipt.update` **reemplaza** `reference` y `note`. Sin archivo, la
  referencia no puede quedar vacía.

## Garantías del push

Cada operación corre en **una transacción** que incluye el registro de su
`opId` en `SyncOperation`. Si el servicio devuelve un fallo, la transacción
se aborta aunque ya hubiera escrito algo, y el rechazo se anota aparte. Así
nunca quedan cambios a medias y un reintento nunca aplica dos veces. Lo
cubren los tests de `src/lib/sync/push.test.ts`.

## Archivos

- `src/app/api/mobile/v1/**/route.ts`: rutas.
- `src/lib/mobile-auth.ts`: token Bearer sobre la tabla `Session`.
- `src/lib/mobile-http.ts`: forma de las respuestas.
- `src/lib/sync/pull.ts`, `src/lib/sync/window.ts`: pull y su ventana.
- `src/lib/sync/push.ts`, `src/lib/sync/op-registry.ts`: push y catálogo.
- `src/lib/sync/tombstones.ts`: lápidas.
- `src/lib/services/*-service.ts`: lógica de negocio compartida con la web.
