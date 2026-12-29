# Caja — App de cuentas y registros contables

App Next.js 15 (App Router) para móvil Y escritorio, con sistema de
diseño propio (v3, ver «Tema»). Español para UI/comentarios.

## Comandos

- `pnpm dev` — dev server en puerto 3002 (Turbopack)
- `pnpm test` — Vitest (`src/**/*.test.{ts,tsx}` co-locados: lógica pura,
  servicios, componentes y los propios dobles de `src/test/`)
- `pnpm build` — build de producción (incluye typecheck)
- `pnpm db:migrate` — migración + seed; `pnpm db:studio` — Prisma Studio
- `pnpm lint` (ESLint CLI) y `pnpm typecheck` (`tsc --noEmit`)
- `pnpm tsx prisma/reset-data.ts --user <correo> --yes` — limpia los datos
  de trabajo de ESE usuario conservando su configuración (`--all` = todos;
  sin `--yes` solo muestra qué borraría)
- `pnpm db:deploy` — `prisma migrate deploy` (producción; no corre en build)
- Deploy: Vercel (build = `prisma generate && next build`); env vars
  DATABASE_URL, DIRECT_URL y ALLOW_REGISTRATION=true (registro abierto;
  app multi-tenant, `false` solo para cerrar el alta en instancias privadas);
  opcional ELTOQUE_API_KEY (gadget «Tasas elTOQUE»)
- `pnpm test:e2e` — Playwright E2E (levanta su propio dev server contra el
  schema `caja_e2e` de Neon, que recrea en cada corrida; requiere puerto
  3002 LIBRE — parar `pnpm dev` antes)

## Arquitectura

- **BD**: Prisma + **Neon Postgres** (credenciales que venían en
  `.env.backup`), en el **schema `caja`** — el schema `public` tiene datos de
  otro proyecto (nov 2025) y NO debe tocarse. `DATABASE_URL` = endpoint
  `-pooler` (runtime), `DIRECT_URL` = endpoint directo (migraciones). Los
  campos kind/status/direction son strings validados con las constantes de
  `src/lib/domain.ts` (única fuente de verdad + labels ES); herencia de
  SQLite que se mantiene. `prisma/dev.db` es el viejo SQLite (legado).
  OJO: `prisma/reset-data.ts` borra datos EN NEON (por eso exige
  `--user`/`--all` y `--yes`). En Neon existe una
  migración `20260715233430_mobile_sync_foundation` aplicada FUERA del repo
  (sin carpeta local): `prisma migrate status` la lista como "not found
  locally" y es normal; `20260922120000_mobile_sync` (idempotente, IF NOT
  EXISTS) se aplicó el 2026-11-05. Las migraciones nuevas deben ser
  aditivas.
- **Dinero**: SIEMPRE enteros en unidades menores (`amountMinor`); tasas
  escaladas ×10 000 (`rateScaled`, `RATE_SCALE`). Aritmética en
  `src/lib/money.ts` (BigInt para conversiones). Formateo estilo tienda
  ("4 750 CUP") en `src/lib/format.ts`. PROHIBIDO usar floats para montos.
- **Saldos derivados**: nunca se almacenan; ver `src/lib/balances.ts`
  (INCOME/ADJUSTMENT suman, EXPENSE/TRANSFER restan, transferencias entrantes
  suman `counterAmountMinor`). La lógica pura de signos/agregación vive en
  `src/lib/balances-core.ts` (con tests); `listAccountsWithBalances` hace 3
  consultas fijas (groupBy por cuenta+kind y por counterAccountId), NUNCA
  volver al patrón de 2 consultas por cuenta.
- **Ingresos/gastos multi-moneda**: en /registrar se puede anotar el monto en
  otra divisa; se convierte a la moneda de la cuenta con la tasa indicada
  (prellenada desde los pares vía `rate-resolve`, editable, dirección
  invertible ⇄). El movimiento se GUARDA en la moneda de la cuenta
  (`amountMinor`, saldos/métricas intactos) y el original queda en
  `counterAmountMinor` + `counterCurrencyId` (columna nueva; en TRANSFER
  ahora guarda la moneda destino) + `rateScaled` (implícita, informativa,
  `impliedRateScaled` en money.ts). Conversión con tasa inversa por división
  BigInt (`convertMinorInverse`) para no perder precisión. El historial
  (`tx-rows.ts`) muestra el monto original en el subtítulo — los `include`
  de transacciones deben traer `counterCurrency`.
- **Fechas y zona horaria**: el servidor calcula y pinta fechas en la zona
  de la app (variable `APP_TIME_ZONE`, por defecto
  `America/Havana`), que `src/instrumentation.ts` fija en `process.env.TZ`
  al arrancar — Vercel corre en UTC y sin esto lo registrado de noche caía
  en el día/mes siguiente. Es una zona por INSTANCIA, no por usuario. En
  cliente, la fecha para `<input type="date">` sale de `toLocalDateISO()`
  (`src/lib/dates.ts`); PROHIBIDO `toISOString().slice(0, 10)` (da la fecha
  UTC). Los límites «hasta el día X» se comparan con `endOfLocalDay`.
  Fechas en texto: `fmtDate` («12 dic 2026») y `fmtDateTime` (+ hora) de
  `src/lib/format.ts`; los formateadores con OTRA forma (sin año, mes largo)
  siguen siendo locales a su vista. «Hoy» se resuelve en el SERVIDOR:
  `DueBadge`, `TxList` y los badges de vencimiento son de servidor, y un
  componente cliente recibe el texto y el tono ya resueltos (si no, la zona
  del navegador rompería la hidratación).
- **Formularios cliente**: las server actions se llaman con `runAction()`
  (`src/lib/run-action.ts`), que convierte un fallo de red en un
  `ActionResult` de error — vale para TODA action que devuelva
  `ActionResult`, también login, registro y cerrar sesión — y `saving` solo
  vuelve a false en la rama de error: tras un éxito el botón sigue
  deshabilitado mientras navega (si no, un segundo toque duplicaba el
  registro). Los formularios que viven en un drawer usan además
  `useFormDrawer()` (`setBusy` bloquea el cierre mientras guarda; `close()` /
  `closeAndGo(href)` al terminar) y NO llaman a `router.refresh()`: la action
  ya revalida y los datos llegan por props. Los controles EN SITIO de una
  página (no navegan ni cierran nada: `SettleInstallment`,
  `LinkedAccountEditor`, archivar/activar de `account-manage.tsx` y
  «Ocultar/Mostrar» de monedas, categorías y denominaciones — esos tres son
  toggles de verdad: un segundo toque antes de pintar los datos nuevos
  deshacía el primero) usan
  `useRefresh()` (`src/lib/use-refresh.ts`): `disabled={saving ||
  refreshing}` y, en la rama de éxito, `refresh()` + `setSaving(false)` en
  la misma tanda, de modo que el control solo se suelta cuando la página
  refrescada está pintada (antes se quedaba muerto si el refresco no traía
  datos nuevos; el contrato completo está en la cabecera del hook). Solo
  dos drawers refrescan, y están documentados en su código: el
  personalizador de Inicio (su `router.refresh()` de siempre: su estado vive
  en la página) y el `ConfirmDrawer` de «Omitir cuota» de
  `SettleInstallment`, que confirma un control en sitio y le pasa el relevo
  con `refresh()`.
- **Errores de servicio**: el `catch` genérico de un servicio devuelve
  `unexpectedFailure(scope, error, mensaje)` (`services/context.ts`), que
  marca `retryable` cuando el fallo es de infraestructura (conexión, pool,
  timeout, deadlock). El push móvil no registra esos como REJECTED y corta
  el lote para reintentarlo entero. Deudas: `lockDebt(tx, id)` ANTES de
  `debtRemainingMinor` (la relectura sola no basta bajo READ COMMITTED) y
  `closeDebtPlans` cuando una deuda queda saldada (`src/lib/debts.ts`).
- **Auth**: User + Session en Prisma. Contraseñas con scrypt
  (`src/lib/password.ts`, sin deps); sesiones de 30 días con token opaco
  (cookie `caja_session` httpOnly, SHA-256 del token en BD,
  `src/lib/auth.ts`). `src/middleware.ts` solo comprueba presencia de cookie
  (edge, sin Prisma) y la validación real está en `src/app/(app)/layout.tsx`
  (`getSessionUser` → redirect a /auth/login). Páginas protegidas viven en el
  grupo `(app)`; login/registro en `src/app/auth/`.
- **Multi-tenancy**: TODOS los modelos raíz llevan `userId` obligatorio
  (Currency, AccountGroup, Account, Category, Transaction, ExchangeRate,
  CashCount, Contact, Debt, PaymentPlan; onDelete: Cascade). Los hijos
  (Denomination, CashCountLine, Installment, DebtPayment) se acotan vía
  padre (`plan: { userId }`, `currency: { userId }`). Unicidades por
  usuario: `[userId, code]` (Currency), `[userId, name]` (AccountGroup),
  `[userId, name, kind]` (Category). Las páginas usan
  `requireSessionUser()` (`src/lib/auth.ts`, redirige a /auth/salir) y las
  server actions `getSessionUser()` + error amigable; las lecturas por id
  usan `findFirst({ id, userId })` (id ajeno = inexistente). Las funciones
  de `src/lib/{balances,metrics,rates,debts,report}.ts` reciben `userId`
  como primer argumento. Al registrarse, `bootstrapUserDefaults`
  (`src/lib/user-defaults.ts`, sin server-only) crea monedas +
  denominaciones + categorías del usuario en la misma transacción;
  `prisma/seed.ts` aplica esos defaults a usuarios existentes sin monedas.
- **Server actions** en `src/app/actions/*.ts`: envoltorios FINOS (sesión por
  cookie + servicio + `revalidatePath` si `success`). La lógica vive en
  **`src/lib/services/*-service.ts`**: validan con Zod (`src/lib/schemas.ts`),
  devuelven `ActionResult<T>` ({success, data|error}), loguean con
  console.error y dan mensajes amigables. Firma `(ctx: {db, userId}, input,
  options?)`: usan `ctx.db` (nunca el `prisma` global) y `inTx(ctx.db, …)` en
  vez de `$transaction`, porque la API móvil los llama dentro de su propia
  transacción. Las creaciones aceptan `options.id` (id generado en el móvil)
  y los borrados raíz anotan `recordTombstone` DENTRO de su transacción. Una
  feature nueva va en el servicio, no en la action. Los servicios se
  testean SIN base de datos sobre `src/test/fake-db.ts` (`createFakeDb(seed)`
  → `db` con `$transaction` que deshace filas y el registro `writes` si la
  operación se rechaza, como las actions web; `tx` = transacción ya abierta,
  sin rollback, como el push móvil; modelos en `MODELS`, relaciones que
  resuelve un `include` en `PARENTS` y `BACK_REFERENCES`; un filtro `where` que no conoce NO casa
  con nada, a propósito): `contact-service`, `debt-service`, `plan-service`,
  `dashboard-service`, `invoice-service`,
  `receipt-service` y `sync/op-registry` tienen su test.
- **API móvil** (`/api/mobile/v1`, app Android `D:\Projects\changebox`):
  token Bearer sobre la tabla `Session`, pull incremental por `updatedAt` +
  lápidas y push idempotente por `opId` que llama a los MISMOS servicios.
  Contrato completo en `docs/mobile-api.md`: si añades una operación que
  muta datos, añádela a `src/lib/sync/op-registry.ts` y al contrato. El
  contrato documenta también la lápida `contact` (el servidor reescribe
  antes las filas que lo referencian, en la misma transacción), la
  semántica de las operaciones de contactos y las «Preferencias de Inicio»
  (tabla de gadgets).
- **Deudas**: saldo pendiente = totalMinor − Σ DebtPayment. Saldar/omitir una
  cuota genera la siguiente vía `advancePlan` (recurrencia en
  `src/lib/dates.ts`, con clamp de fin de mes). Cuota VENCIDA es estado
  derivado (PENDING + dueAt pasado), no hay cron. `/deudas` lista TODAS las
  deudas sin filtro por defecto (filtro Todas/Por cobrar/Por pagar vía
  `?dir=cobrar|pagar`; antes el default RECEIVABLE escondía las por pagar) y
  las saldadas/canceladas NO desaparecen: van a la sección «Historial»
  (badge Saldada/Cancelada). Dos KPIs con el pendiente por moneda, «Me
  deben» / «Debo» (`src/components/totals-stat-card.tsx`), y el badge «N con
  cuota vencida», calculados sobre TODAS las abiertas, ANTES del filtro: la
  dirección se filtra en memoria. Las abiertas se ordenan por urgencia
  (`compareDebtsByUrgency`; el historial conserva el orden de la consulta) y,
  si el filtro casa filas pero ninguna abierta, la lista lo avisa. Lógica
  pura en `src/lib/debts-core.ts` (con tests): `sumAmounts`, `debtProgress`,
  `abonadoLabel` («Abonado X de Y (N%)», la frase que fijan los E2E: se
  pinta como UN solo elemento), `pendingByCurrency`, `settleDefaultMinor` y
  `compareDebtsByUrgency`. Cada fila lleva avatar de iniciales, barra de
  progreso del abonado y badge de la próxima cuota (`DueBadge`);
  `ClosedDebtRow` dice de quién era («Por cobrar · <descripción>»).
  Detalle `/deudas/[id]`: badges de dirección y estado en la cabecera; el
  `Ticket` resumen es «Pendiente» (abierta), «Total saldado» (saldada) o
  «Quedó sin cobrar/pagar» (resto); cada abono es UN enlace a
  `/movimientos/<transactionId>` con la cuenta y el monto con signo. El
  abono se registra en el drawer `abono` (`DebtPaymentForm` recibe
  `direction`: enviar = «Registrar cobro» / «Registrar pago»; el título del
  drawer y los rótulos de los campos no cambian, los usan los E2E).
  `openDebtsOverview(userId)` (`src/lib/debts.ts`, con `cache()`, UNA
  consulta, solo OPEN, ya ordenadas) alimenta los gadgets de Inicio y
  `dashboardMetrics`: el array se comparte dentro del render — copiar antes
  de reordenar. Deudas y planes se pueden ELIMINAR desde su detalle
  (`src/components/delete-entity-button.tsx`, confirmación en
  `ConfirmDrawer` → `deleteDebt`/`deletePlan`): se borra el seguimiento (abonos, planes
  vinculados y cuotas — DebtPayment es Restrict y se borra antes; las
  cuotas caen por Cascade) pero los movimientos de las cuentas se
  CONSERVAN (los saldos no cambian; el movimiento solo pierde el vínculo).
- **Facturas** (`/facturas`): algo por pagar o por cobrar, con las MISMAS
  direcciones que las deudas (`DEBT_DIRECTIONS`). Una factura no es dinero
  movido: no toca saldos ni gastos; solo lo hacen sus pagos
  (`InvoicePayment`), que crean un movimiento con `registerIncomeExpense`
  DENTRO de la transacción de `payInvoice` (hereda conversión y desglose). El
  pago se apunta en la moneda de la FACTURA; si la cuenta usa otra, ese monto
  es el `counterAmountMinor` del movimiento (`invoiceAmountOfMovement`), así
  que `Invoice.accountId` (cuenta habitual) admite CUALQUIER moneda, al
  contrario que deudas y planes. Estados OPEN/PAID/CANCELLED; vencida y
  «pagada en parte» son derivados. Lógica pura en `src/lib/invoices-core.ts`
  (con tests: rótulos, `invoiceTone`, `compareInvoicesByUrgency`), filas en
  `invoice-cards.ts` + `components/invoice-card.tsx`, servidor en
  `src/lib/invoices.ts`: `lockInvoice` ANTES de `invoicePaidMinor` y
  `syncInvoiceStatus` tras tocar pagos o total (nunca cambia una anulada).
  **Desglose** (petición del usuario, 2026-12-29: para eso quiere las
  facturas): `InvoiceItem` son los gastos que agrupa («Bebidas»,
  «Transporte»…) y NO son movimientos: en la cuenta solo se ve el pago, UNA
  operación enlazada a la factura, y el detalle vive en la factura (sección
  «Desglose»). Con gastos, `totalMinor` es SIEMPRE su suma (la hace el
  servidor); sin ellos es la de «Un solo monto». Se reemplazan enteros al
  editar (`items` ausente = conservar, `[]` = quitar) y no llevan categoría
  propia: clasifica la de la factura. Formulario: `invoice-items-field.tsx`
  sobre `readItemDrafts` (`invoices-core.ts`); «Crear y pagar» navega a
  `/facturas/<id>#panel=pago`.
  Con pagos no cambian moneda ni dirección. Editar o eliminar el movimiento
  que pagó, o eliminar su cuenta, ajusta el pago y reabre o salda la factura.
  Eliminar la factura conserva los movimientos. Si el saldo no alcanza, el
  formulario AVISA pero deja pagar (la app tampoco bloquea un gasto).
  `InvoicePayment.transactionId` es null en un pago hecho solo con comprobante
  (ver «Comprobantes»). Los totales de facturas NO se
  suman a los de deudas (KPIs de `/deudas`, `/contactos` y gadgets).
  Revalidación: `revalidateInvoicePaths` / `revalidateInvoiceFormHosts`. La
  conversión con tasa de `RegisterForm` e `InvoicePaymentForm` es la misma,
  `src/lib/op-rate.ts` (con tests).
- **Comprobantes** (`/comprobantes`): foto, PDF o referencia de un pago (al
  menos una de las dos cosas). `Receipt` + `ReceiptLink`, que rellena UNA de
  tres claves: `invoiceId`, `transactionId` (cualquier movimiento, también
  abonos, cuotas y transferencias) o `invoicePaymentId`. Uno mismo respalda
  varias cosas y puede quedarse sin vincular. Servicio
  `receipt-service.ts` (con tests). `payInvoiceWithReceipt` paga una factura
  SIN movimiento ni cambio de saldos: el comprobante es la única prueba de ese
  pago, así que no se puede eliminar ni desvincular hasta quitar el pago
  (`removeReceiptPayment`, que reabre la factura). El archivo no se sustituye:
  editar cambia referencia, fecha y nota.
  Archivos: `src/lib/storage.ts` (S3 con `aws4fetch`, bucket PRIVADO de Neon
  Object Storage; variables `STORAGE_*` de `.env.example`, porque Vercel
  reserva varias `AWS_*`). Sin configurar, `fileStorage()` es null y solo se
  admite la referencia. Se suben por la server action en un FormData (`data`
  en JSON + `file`; `serverActions.bodySizeLimit` en `next.config.ts`) y se
  leen SOLO por `GET /api/comprobantes/[id]`, que exige sesión y propiedad:
  nunca enlaces directos al bucket, y `fileKey` no sale del servidor (el pull
  móvil la omite). Reglas en `src/lib/receipt-file.ts` (con tests): 4 MB por
  archivo, 300 MB por usuario y tipo decidido por los primeros BYTES
  (`sniffFileType`), nunca por el nombre. El navegador reduce la foto antes
  (`compress-image.ts`). Ojo al tráfico: el plan gratuito de Neon suspende la
  BD al agotarlo, así que las listas NO cargan miniaturas. El archivo se sube
  antes de la transacción y se retira si falla; al eliminar se borra después.
  Piezas: `ReceiptsSection` (factura y movimiento, drawer «Adjuntar»),
  `ReceiptFields` + `useReceiptDraft`, `InvoicePaymentOptions` (drawer de pago:
  «Con una cuenta | Solo comprobante») y `ReceiptRemoveButton`. Revalidación:
  `revalidateReceiptPaths` (cambia un comprobante) y `revalidateReceiptHosts`
  (cambia algo que un comprobante nombra).
- **Mensualidades** (`/mensualidades`): los planes de cuotas tienen vista
  propia, separada de `/deudas` (antes vivían en `/deudas/plan/*`; los
  enlaces viejos siguen vivos por `redirects()` en `next.config.ts`). La
  lista muestra TODOS los planes (standalone y ligados a deuda) con el
  NOMBRE DEL CONTACTO (`contact` propio o el de la deuda), frecuencia,
  cuotas saldadas y badge de vencimiento; filtros Todas/Que pago/Que cobro
  (`?tipo=pagar|cobrar`) y sección «Finalizadas» para los inactivos. Si la
  próxima cuota vence en ≤7 días (o ya venció) la fila trae el
  `SettleInstallment` embebido (`planCanSettle` en `plan-card.tsx`): se
  despachan varias mensualidades sin entrar al detalle. Los KPIs suman el
  compromiso mensual por moneda (antes del filtro) separando
  pago/cobro — lógica pura en `src/lib/plans-core.ts` (con tests):
  `monthlyEquivalentMinor` (semanal ×52/12, quincenal ×26/12, ONCE = 0),
  `monthlyCommitmentByCurrency`, `nextPending`, `comparePlansByUrgency`,
  `dueTone` (el ternario de color del badge, antes repetido en cada vista),
  `planContactName` / `planContactId` (contacto EFECTIVO: el del plan o el
  de su deuda), `installmentHref` (`/deudas/<debtId>` si cuelga de una
  deuda, si no `/mensualidades/<id>`) y `upcomingPlans`. `PLAN_CARD_INCLUDE`
  (`src/lib/debt-cards.ts`) trae SOLO la primera cuota PENDING (`take: 1`)
  y `_count` de las PAID: un plan materializa UNA cuota pendiente a la vez
  (`advancePlan`), así que NO volver a cargar todas las cuotas para
  contarlas en JS (lo fija `debt-cards.test.ts`). `activePlansOverview`
  (`src/lib/plans.ts`, `cache()`, una consulta ligera, planes activos por
  urgencia) alimenta los gadgets; tampoco se muta su array. Detalle
  `/mensualidades/[id]`: cinco consultas en un `Promise.all`; KPIs Cuota
  (con «≈ X al mes» si no es mensual), «Pagado»/«Cobrado» (rótulo EXACTO,
  suma de los movimientos de sus cuotas), «Cuotas saldadas» y
  Termina/Terminó/Fin previsto; «Historial de cuotas» lista solo las
  resueltas (últimas 24) con el monto REAL del movimiento, y solo las que
  tienen movimiento son enlace; el lateral lleva «Próxima cuota» con el
  form de saldar, «Próximas fechas» (3 proyectadas con `projectDueDates` de
  `dates.ts`; ese encabezado NO puede contener «Próxima cuota») o
  «Mensualidad finalizada» con el motivo deducido y un enlace `panelHref` a
  «Nueva mensualidad». Lógica pura en `src/lib/plan-detail.ts` (con tests):
  `upcomingSchedule`, `totalInstallments`, `planEndReason`, `endDateLabel`.
  `PlanForm` esconde «Termina el» y no envía `endAt` con frecuencia ONCE.
  «Próxima cuota» es un `Ticket` DENTRO de su `<section>`: talón con fecha y
  monto, y el form de saldar bajo el corte.
  `SettleInstallment`: raíz `role="group"` («Cuota de <label>» o «Saldar
  cuota»); monto + botones son un `<form>` (Enter salda) y el Select de
  cuenta va FUERA de él; «Omitir» solo abre un `ConfirmDrawer` («¿Omitir
  esta cuota?»), que al ir por portal deja en la página exactamente un
  combobox y un «Cobrar»/«Pagar» (contrato E2E). En cada punto de montaje:
  `key = ${cuotaId}-${cuentaId ?? "none"}-${montoPropuesto}` y
  `defaultAmount` de `settleDefaultMinor` — el monto propuesto va en la
  `key` para que un abono libre que baja el pendiente re-inicialice el
  campo.
- **Tonos de los compromisos**: mapa ÚNICO en `src/lib/commitment-tones.ts`
  (con test): `debtTone(direction, status)` y `planTone(kind, {active,
  overdue})` devuelven `ok` (me deben / cobro), `brand` (debo / pago),
  `danger` (cuota vencida) o `neutral` (cerrada / finalizada) — se pasan tal
  cual a `EntityAvatar tone`; además `TILE_TONE` (tesela cuadrada con
  flecha), `TONE_INK`, `debtIcon` / `planIcon` (ArrowDownLeft = entra,
  ArrowUpRight = sale). El ámbar NUNCA codifica dirección (antes «lo que
  pago» salía ámbar en /deudas y verde-azul en /mensualidades). Los tintes
  ok y brand se parecen a 36 px: donde se mezclan direcciones, la dirección
  va TAMBIÉN en texto («Por cobrar · …», «Pago · …»). Lo usan `DebtCard`,
  `PlanCard`, los dos detalles, los gadgets, «Próximos vencimientos», la
  campana, el detalle de movimiento y «Compromisos vinculados» de la
  cuenta; `/contactos` sigue el mismo criterio con los tonos de
  `EntityAvatar`.
- **Cuenta vinculada**: `Debt.accountId` y `PaymentPlan.accountId` (opcionales,
  onDelete: SetNull, misma moneda validada en la action) guardan la cuenta
  preferida; se elige al crear y se edita en el detalle
  (`src/components/linked-account-editor.tsx` + actions `setDebtAccount` /
  `setPlanAccount`). Se muestra lo MÍNIMO: el editor es una fila compacta
  («Cuenta habitual» + select) pegada al form que la usa, sin sección ni
  título propios, y `SettleInstallment` esconde su selector tras «Cambiar»
  cuando ya hay cuenta vinculada. Los forms de abono/cuota la preseleccionan
  (`defaultAccountId`) y llevan `key` por cuenta para re-inicializarse al
  cambiarla. El editor restaura el valor anterior ante cualquier fallo
  (también de red), se re-sincroniza con `currentAccountId` y sigue
  deshabilitado hasta que el refresco se asienta (`useRefresh`). En el
  detalle de la cuenta, «Compromisos vinculados»
  (`src/app/(app)/cuentas/[id]/linked-commitments.tsx`) lista en solo
  lectura las deudas abiertas y mensualidades activas que la tienen como
  cuenta habitual (un plan que cuelga de una deuda listada no se repite).
- **Grupos de cuentas**: `AccountGroup` (borrar → cuentas a "Sin grupo" vía
  onDelete: SetNull). Gestión en el drawer «Grupos» de `/cuentas`
  (`src/components/group-manager.tsx`), asignación al crear la cuenta y en
  el drawer «Editar cuenta» de su detalle; el listado `/cuentas` agrupa con subtotal
  consolidado en base (prefijo «≈») MÁS chips con el total por cada divisa
  usada en el grupo (`totalsByCurrency` en `balances-core.ts`, con tests) —
  los chips se omiten solo si el grupo entero está en la base, y se muestran
  aunque falte alguna tasa (el consolidado sí desaparece sin tasa).
- **Cuentas de control** (`Account.excludeFromTotals`, por defecto false;
  casilla `src/components/control-account-field.tsx` en el alta y en «Editar
  cuenta»): llevan su saldo e historial como cualquiera, pero NO cuentan en
  los totales generales: saldo total y «Por moneda» (Inicio, `/cuentas`,
  gadget de totales), ingresos/gastos/neto, serie mensual, top de categorías,
  «Resumen de ingresos» sin cuenta y totales de `/movimientos`. SÍ cuentan al
  mirar esa cuenta en concreto (su detalle, `/movimientos?cuenta=`, gadget con
  `accountId`). Toda cifra general NUEVA debe filtrar con `countedAccounts` o
  `COUNTED_TX_WHERE` (`balances-core.ts`, con tests). El subtotal de un grupo
  también las omite, salvo que el grupo sea solo de control
  (`groupSubtotalAccounts`). Las transferencias nunca son ingreso ni gasto:
  pasar dinero a una de control baja el saldo total. Siguen apareciendo en las
  listas, el CSV y el mapa de actividad; deudas y mensualidades no cambian.
- **Tipos de cuenta**: CASH | CASH_BOX | BANK | DIGITAL (`domain.ts`).
  CASH_BOX («Caja (denominaciones)») es como CASH pero su detalle muestra
  «Denominaciones en caja» (`src/components/denomination-availability.tsx`).
  Los guards de arqueo usan `isCashLikeType()` (CASH y CASH_BOX) — nunca
  comparar `type === "CASH"` a mano.
- **Desglose de denominaciones en movimientos**: modelo
  `TransactionDenomination` (transactionId + accountId del LADO afectado +
  denominationId + quantity; un TRANSFER puede llevar desglose de origen y
  de destino). En /registrar, si el lado es CASH_BOX con denominaciones, el
  desglose es obligatorio (cliente,
  `src/components/denomination-breakdown-field.tsx`) y la action lo valida
  (`checkDenominationLines`: denominaciones de la moneda de la cuenta, sin
  repetidas, Σ = monto YA convertido de ese lado). «Sugerir distribución» =
  `suggestDistribution` en `counting.ts` (mayor-primero con backtracking —
  cubre el billete de 3 CUP — y respeta stock en salidas). La disponibilidad
  es DERIVADA en `src/lib/denominations.ts` (`accountDenominationStock`):
  último arqueo ± desgloses con `occurredAt` posterior, signo por
  `movementLineSign` (INCOME/destino +, EXPENSE/origen −, ADJUSTMENT 0).
  Movimientos sin desglose (abonos, cuotas, actions externas) NO alteran el
  stock: su efecto aflora como diferencia en el siguiente arqueo. El detalle
  de movimiento muestra el desglose; editar/eliminar denominaciones cuenta
  también `txLines` como uso.
- **Conteo por denominaciones**: filas compartidas en
  `src/components/denomination-counter.tsx` (subtotal en línea propia bajo
  la fila: no se desborda en móvil) sobre la lógica pura de
  `src/lib/counting.ts` (clampQty/countedTotalMinor, con tests). Las usan el
  arqueo (`/conteo/[id]`) y la calculadora `/calculadora` (contar efectivo
  por moneda SIN cuenta ni escritura en BD; accesos con icono calculadora en
  Inicio, /conteo, /mas y el sidebar). Las dos pantallas comparten esqueleto,
  exportado del mismo archivo: `COUNT_LAYOUT` (`{root, list, aside}`) y
  `CountSummary({total, children})`. En móvil el resumen queda pegado arriba
  (el lateral es `display: contents` y el resumen `order-first`); en
  `@4xl/main` es la columna derecha. `CountSummary` pinta `total` como UN
  nodo de texto y se monta UNA vez por pantalla (`e2e/arqueo.spec.ts` casa
  «1 750 CUP» con un solo elemento): por eso NO es un `StatCard`, que parte
  cifra y unidad; su `-mx-5 px-5 md:mx-0 md:px-0` depende del `px-5 md:px-0`
  de `PageBody`. Los botones −/+ no fijan tamaño propio (`Button
  size="icon"`: 44 px táctil / 36 px `dense:`). `/conteo/[id]` sin
  denominaciones activas muestra un `EmptyState` que enlaza a
  `/monedas/[currencyId]`. Vocabulario: «arqueo» es el acto de contar UNA
  caja («Hacer arqueo»); «Conteo de efectivo» es la sección.
- **Buscador general** (`src/components/global-search.tsx`): campo en la barra
  superior de escritorio (Ctrl/Cmd+K) y, en móvil, bajo la cabecera de Inicio;
  los resultados salen SIEMPRE en un popover bajo el campo (petición del
  usuario, 2026-12-26), no en una página ni en un modal. Desde 2 letras busca
  en cuentas, contactos (también por teléfono), deudas, mensualidades,
  facturas (concepto, número, contacto o monto total exacto; NO en los gastos
  de su desglose), movimientos (nota, categoría, cuentas, tipo o monto
  exacto), comprobantes (referencia, nota o nombre de archivo; `fileKey` ni se
  consulta), categorías (enlazan a sus movimientos) y monedas: 5 por grupo. El
  número de factura y la referencia van en `code` (`Searchable`), que casa
  también sin separadores («F-2026/14» = «f202614»). Las páginas («Ir a»,
  `SEARCH_PAGES`) se resuelven en el cliente: una página nueva se añade ahí.
  Patrón combobox: el foco no sale del campo, y cada resultado es un `<Link
  role="option">`. Lógica pura en `src/lib/search-core.ts` y consultas en
  `services/search-service.ts` (con tests los dos). Lo corto se compara en
  memoria sin acentos; los movimientos se filtran en la BD, que SÍ distingue
  acentos: por eso `accentVariants` prueba las grafías con tilde y «ñ», y
  `escapeLike` escapa `%` y `_` (Prisma no lo hace). Se pide por `POST
  /api/buscar` y no por server action (se cancela al seguir tecleando) ni por
  GET (lo buscado no debe quedar en la URL). Aspecto compacto y minimalista
  a petición del usuario (2026-12-28): relleno `subtle` sin borde, 32 px y
  `max-w-56` con ratón (40 px y texto de 16 px en táctil), teselas de 28 px
  y popover de 22rem; no volver al `Input` con borde de los formularios.
- **Notificaciones de vencimientos**: campana con las cuotas PENDING y las
  facturas pendientes vencidas o que vencen en ≤7 días
  (`upcomingInstallments` + `upcomingInvoices`, mezcladas por fecha en
  `mergeUpcoming` de `src/lib/upcoming.ts`, igual que en Inicio; máx 8; contador ámbar, rojo
  si hay vencidas). `src/components/installment-notifications.tsx` (server) →
  `notifications-bell.tsx` (client, dropdown shadcn). En escritorio vive en la
  barra superior del layout de `(app)`, dentro de `<Suspense>` y con
  `try/catch` (el `error.tsx` de (app) no cubre a su propio layout: un fallo
  de BD deja la campana vacía en vez de tumbar la app); en móvil, en la
  cabecera de Inicio, alimentada por las filas que la página ya carga
  (`toInstallmentNotices`). `upcomingInstallments` va con `cache()` de React:
  campana y sección «Próximos vencimientos» comparten una consulta. El layout
  NO se re-renderiza al navegar: la campana se refresca con cada acción que
  revalida y al recargar. Cada aviso (`InstallmentNotice`) lleva `kind` y
  `dueTone` además del texto, resueltos en el servidor por
  `toInstallmentNotices` (la campana es cliente); la tesela usa el mapa de
  tonos de los compromisos y el subtítulo dice «Pago · contacto» / «Cobro ·
  contacto» / «Factura por pagar · contacto». El `aria-label` es
  «Notificaciones: N vencimientos» (en singular con uno) y el pie, «Ver
  mensualidades» más «Ver facturas» si hay alguna. Las líneas secundarias de cada
  fila llevan `font-normal` (el ítem de menú viene en `font-medium`).
- **Editar/eliminar cuentas**: en el detalle,
  `src/components/account-manage.tsx` (archivar/activar y eliminar con
  `ConfirmDrawer` que avisa del borrado del historial) y el drawer «Editar
  cuenta» (`account-edit-form.tsx`: nombre, icono, grupo y «Cuenta de
  control» en un solo
  formulario que envía solo lo que cambió). Archivar/activar usa
  `useRefresh` (el botón sigue deshabilitado hasta pintar la página
  refrescada); una cuenta archivada abre con `ArchivedAccountNotice`
  (primer hijo de `PageBody`, con su «Activar»; sustituye al badge de la
  cabecera), que comparte `useArchiveToggle` con `AccountManage`.
  `deleteAccount` borra en cascada TODO el historial: movimientos por ambos
  lados (incluidas transferencias con otras cuentas), arqueos y los
  DebtPayment de esos movimientos (FK Restrict — se borran antes y el
  pendiente de la deuda reaparece al ser derivado).
  Installment.transactionId queda en null (SetNull; la cuota sigue PAID) y
  Debt/PaymentPlan vinculados en null (SetNull). Archivar sigue siendo la
  opción que conserva el historial. Como el pendiente de las deudas cambia,
  `deleteAccount` revalida también `/contactos`.
- **Vistas de cuentas**: `/cuentas` abre con un `StatGrid`: «Saldo total»
  (`consolidatedTotalMinor`; «≈» salvo que todo esté en la base; «—» con
  enlace a `/tasas` si falta una tasa) y «Por moneda» (`TotalsStatCard`,
  oculta si todo está en la base), sin consultas nuevas. `/cuentas/[id]` NO
  usa `SplitLayout`: es una rejilla de 12 columnas escrita en la página
  cuyas columnas son `contents` en móvil, para poder subir piezas sueltas —
  el `StatCard` «Saldo actual» va `order-first` (aparece UNA sola vez: lo
  buscan los E2E) y `DenominationAvailability` `-order-1`, justo tras el
  saldo. «Ver todos los movimientos» (→ `/movimientos?cuenta=<id>&mes=todos`)
  es HERMANO posterior del `<section>` «Movimientos recientes», nunca hijo,
  y el contador «Últimos N de M» es un `<span>`:
  `e2e/registrar-gasto.spec.ts` exige que los enlaces de esa sección sean
  exactamente las filas. Drawer de alta (`account-form.tsx`): `TYPE_HELP`
  explica cada tipo bajo el `Segmented` («El tipo no se puede cambiar
  después») y el selector de icono es el último campo; ningún texto nuevo
  puede ir dentro de un `<label>` ni un rótulo contener «nombre» (el E2E
  usa `getByLabel('Nombre')`, que casa por subcadena). `GroupManager`: el
  error de renombrar sale bajo el campo (`FormError`), el badge se pinta
  siempre («Sin cuentas» con 0) y solo hay una fila en modo edición o
  confirmación a la vez.
- **Compartir cuenta (código de seguimiento 24 h)**: modelo `AccountShare`
  (userId + accountId + `token` ÚNICO EN CLARO — a diferencia de Session,
  para que el propietario pueda volver a copiar el enlace — + expiresAt +
  revokedAt; Cascade desde User/Account). Lógica pura en
  `src/lib/account-share.ts` (con tests: `SHARE_TTL_MS` = 24 h,
  `isShareActive`, `shareRemainingLabel`, `isWellFormedShareToken`,
  `sharePath`) y capa servidor en `src/lib/shares.ts` (`issueShare` revoca
  el vigente y borra los caducados de la cuenta: como mucho UN código
  vigente por cuenta; `resolveShareToken` valida forma + existencia +
  vigencia). Actions `createAccountShare`/`revokeAccountShare` en
  `src/app/actions/share-actions.ts`. Panel del propietario en el detalle de
  cuenta (`src/components/account-share-panel.tsx`: enlace, «Vence en»,
  copiar/compartir nativo/nuevo código/revocar; origin y reloj se fijan
  tras montar; «Nuevo código» y «Revocar» se confirman en línea — mapa
  `CONFIRM` — porque los dos invalidan el enlace ya enviado, y las dos
  actions van por `runAction`). Vista pública en `src/app/compartir/`
  FUERA del grupo `(app)` (sin sesión, sidebar ni bottom nav; `robots:
  noindex`):
  `/compartir` = portada para pegar el código (acepta también la URL
  entera) y `/compartir/[token]` = saldo actual + gráfico de actividad +
  últimos 100 movimientos con `TxList readOnly` (las filas no enlazan al
  detalle privado). Código inválido/caducado/revocado → redirect a
  `/compartir?invalido=1`. El middleware deja pasar `/compartir*` sin
  cookie. Es SOLO LECTURA: nada de esa vista escribe en BD. La caducidad la
  pinta `ShareExpiryCard` (`src/app/compartir/share-expiry-card.tsx`,
  cliente; lógica pura en `src/app/compartir/expiry.ts`, con tests): el
  primer render usa el `renderedAt` del servidor (sin salto de
  hidratación), la hora de corte en el reloj del visitante aparece tras
  montar, se actualiza cada 30 s y acaba en «Caducado». El `StatGrid` va
  con `stack` (en móvil el saldo ocupa la fila entera) y el formulario del
  código borra su error al teclear.
- **Actividad de la cuenta**: gráfico de barras a todo el ancho en el detalle
  (`src/components/account-activity-chart.tsx`, SVG puro sin librería):
  entradas hacia arriba (ok) y salidas hacia abajo (danger) sobre la línea
  cero, extremos redondeados, rejilla simétrica recesiva, tooltip por columna
  y chips de período (7 días/1 mes → buckets diarios, 3 meses → semanales,
  1 año/Todo → mensuales) resueltos EN EL CLIENTE: la página pasa el libro
  mayor completo como deltas `{t, deltaMinor}` livianos (esa consulta
  sustituye al viejo count de movimientos) y cambiar de período no toca el
  servidor. Lógica pura en `src/lib/account-activity.ts` (con tests): delta
  con signo por movimiento desde la perspectiva de la cuenta (transferencia
  entrante = `counterAmountMinor`), aritmética de calendario local
  (`startOfDay/Week/Month`, `bucketRange`) y `aggregateActivity`. Los buckets
  se calculan tras montar (`now` vive en estado) porque la zona horaria del
  servidor rompería la hidratación; los totales del período
  (entradas/salidas/neto) hacen también de leyenda (`PeriodTotal`: cifra en
  un span sin corte y unidad aparte, con un espacio real entre ambas).
- **Orden de los listados de movimientos**: SIEMPRE del más reciente al más
  antiguo, tal cual sale de la consulta (`occurredAt desc`, desempate
  `createdAt desc`): `/movimientos`, «Movimientos recientes» del detalle de
  cuenta, el gadget de cuenta de Inicio y `/compartir/[token]`. A petición
  del usuario (2026-11-27) — NO invertir las filas al pintar (un `.reverse()`
  de agosto dejaba el más reciente al final). Lo vigila
  `e2e/registrar-gasto.spec.ts`. El CSV de `/api/export` NO entra en esta
  regla: sigue en orden ascendente. La misma regla vale para «Movimientos
  recientes» de la ficha de contacto. Filas (`src/components/tx-list.tsx`):
  la fecha abre el subtítulo en su propio `<time>` que no encoge («16 dic»;
  el año solo si no es el actual, `txDateLabel`) y lo que se trunca es el
  resto (cuenta · nota). `TxList` resuelve «hoy» al pintar: SOLO desde
  componentes de servidor. Exporta `txKindIcon`, `txTone`, `TX_TONE_CLASS`
  y `txDateLabel`; el título sale de `txTitle(tx, perspectiveAccountId?)`
  en `src/lib/tx-rows.ts` (con tests), el mismo en las filas y en el `<h1>`
  del detalle. Las transferencias antiguas tienen `counterCurrencyId` null:
  la moneda destino cae a `counterAccount.currency` (tercer argumento de
  `toTxRow`), así que esas consultas incluyen `counterAccount.currency`.
- **`/movimientos`**: barra de filtros (`filter-bar.tsx`, sin enlaces) con
  un `Segmented` explícito «Mes | Todo» (`aria-label` «Período»); el paso de
  mes es un `role="group"` «Mes» que desaparece en modo todo («Todo el
  historial»); los selectores en línea se nombran «Cuenta: valor». Con ratón
  toda la barra mide 36 px. KPIs Ingresos / Gastos / Neto (`StatGrid
  cols={3}`, «≈» si algún monto se convirtió) con la nota de tasa faltante
  debajo; en móvil la lista va antes de «Gastos por categoría»; el CSV es
  una acción de la cabecera (`<a aria-label="Exportar CSV">`). Los nombres
  de categoría son texto, NO enlaces (los E2E cuentan los enlaces de la
  página). Si la cuenta o categoría del filtro está archivada/oculta, sigue
  en las opciones como «Nombre (archivada)» / «Nombre (oculta)».
- **Registrar un movimiento**: todos los accesos (Inicio, detalle de cuenta,
  gadget de cuenta, «+» móvil, vacío de `/movimientos`) son `RegisterTrigger`
  (`src/components/register-trigger.tsx`), que abre `RegisterForm`
  (`src/components/register-form.tsx`) sin salir de la página: popover
  anclado al botón en md+ y hoja inferior en móvil. No enlazar a
  `/registrar` con un `<Link>` suelto. Al guardar en el panel se cierra y NO
  navega. Las opciones se piden al abrir con `GET /api/registrar`
  (`loadRegisterOptions`), un GET y no una action porque abrir apila una
  entrada en el historial (ver «Historial y server actions»). El acceso
  sigue siendo un enlace: con Ctrl o ya en `/registrar` va a la PÁGINA, que
  se conserva para enlaces directos y al guardar va al detalle de la cuenta.
  Lógica pura en `src/lib/register-core.ts`. Sin cuentas se pinta
  `NoAccountsYet` (no `RegisterForm`), cuyo CTA lleva al drawer «Nueva
  cuenta» de `/cuentas`. Con menos de dos cuentas «Transferencia» sale deshabilitada
  (`MODES_SINGLE_ACCOUNT`) y `?tipo=transferencia` cae a gasto. La flecha
  atrás vuelve a `/cuentas/<id>` si `?cuenta=` es una cuenta activa válida.
- **Detalle de movimiento**: `/movimientos/[id]` (todas las filas de
  `tx-list.tsx` enlazan ahí). `page.tsx` solo hace sesión + consulta +
  `notFound`; la vista es `movement-detail.tsx` (`MovementDetail`, testeada
  con fixtures). Es un `Ticket` a la izquierda (5 columnas; comprobantes,
  vínculos y borrado a su derecha): el monto va en el talón (no hay fila
  «Monto») y el desglose de denominaciones y la nota son cuerpos del ticket;
  muestra cuentas origen/destino, monto original multi-moneda («Monto
  recibido» solo si difiere del enviado), tasa (`fmtRate`, counterCurrency
  por 1 de la moneda del movimiento), categoría, nota, fechas («Registrado
  el» solo si se anotó otro día) y «Vinculado a»: filas-enlace a su
  deuda, mensualidad, factura y contacto si nació de un abono, cuota o pago
  de factura (la consulta selecciona el contacto en `debtPayment.debt`,
  `installment.plan`, `installment.plan.debt` e `invoicePayment.invoice`). Un ajuste de arqueo muestra la tarjeta «Ajuste
  de un arqueo» sin Editar/Eliminar («Hacer arqueo» solo si
  `isCashLikeType` y la cuenta no está archivada).
- **Editar/eliminar movimientos**: desde el detalle. Editar
  (`/movimientos/[id]/editar` + `updateTransaction`): monto, monto del otro
  lado (transferencias entre monedas y multi-moneda; la tasa implícita se
  recalcula), categoría, fecha (conserva la hora original) y nota; el
  desglose de denominaciones REEMPLAZA al anterior (en salidas el stock
  «devuelve» lo que el movimiento ya sacaba). NO se cambian tipo ni cuentas
  (eliminar y re-registrar). Los ADJUSTMENT no se editan. Si el movimiento
  nació de un abono/cuota, el DebtPayment acompaña al monto (pendiente
  releído dentro del `$transaction`; deuda PAID⇄OPEN, nunca toca CANCELLED).
  Eliminar (`deleteTransaction` vía `delete-entity-button`): bloqueado si el
  ajuste pertenece a un arqueo; borra el DebtPayment antes (Restrict, el
  pendiente reaparece y la deuda PAID vuelve a OPEN); la cuota queda PAID
  sin vínculo (SetNull), igual que en `deleteAccount`. Editar o eliminar un
  movimiento nacido de un abono/cuota revalida también `/contactos` y sus
  fichas (pintan el pendiente por persona).
- **Clasificación de monedas**: `Currency.kind` = CASH (efectivo) | DIGITAL
  (sin efectivo, ej. MLC; constantes en `domain.ts`). Las digitales no
  llevan denominaciones (al crearlas no se siembra la serie 1-2-5, y su
  detalle oculta la gestión) ni admiten cuentas CASH/CASH_BOX
  (`createAccount` lo valida y el form filtra el selector). Cambiar de
  clasificación: `setCurrencyKind` +
  `src/app/(app)/monedas/[id]/currency-kind-editor.tsx`; pasar a DIGITAL
  exige moneda sin denominaciones y sin cuentas de efectivo/caja.
- **Monedas**: gestionables en `/monedas` (crear con clasificación, ocultar,
  cambiar base, denominaciones por divisa). Denominaciones (`/monedas/[id]`) y categorías
  (`/categorias`) se crean y editan en drawer (`denomination-form.tsx`,
  `category-form.tsx`) y se eliminan con `ConfirmDrawer`, desde un menú ⋮
  por ítem (con `modal={false}` para no disputarle el foco al drawer);
  eliminar (y editar denominaciones) solo si no tienen uso (arqueos/
  movimientos) — con uso, ocultar (validado en la action y avisado en el UI).
  `minorToAmountInput()` en `src/lib/money.ts` convierte menores → texto de
  input (inverso de `parseAmountToMinor`). En `/monedas` cada fila es una
  línea con sus acciones en el menú ⋮ (`currencyMeta()` arma la línea de
  datos con plurales; orden: base primero, ocultas al final). Los tres
  gestores (monedas, categorías, denominaciones) bloquean TODOS los ⋮
  mientras un cambio de visibilidad está en vuelo (estado local alrededor de
  `runAction`, sin `router.refresh` ni `useTransition`). Vocabulario: la
  visibilidad es «Ocultar» / «Mostrar» (nunca «Activar», que queda para
  desarchivar cuentas) con toasts «Moneda/Categoría/Denominación visible»;
  los listados de registros pasados son «Historial», no «Histórico»; el uso
  de una denominación es «1 uso» / «N usos» y cuenta «arqueos o
  movimientos».
- **Tasas por PARES**: `ExchangeRate` relaciona fromCurrency→toCurrency
  (destino por 1 de origen, ×10 000). Resolución en `src/lib/rate-resolve.ts`
  (pura: directo → inverso → compuesto vía base) y `src/lib/rates.ts`
  (servidor). `latestRatesByCurrency()` mantiene su interfaz histórica
  (moneda→base) resolviendo desde pares, por lo que cambiar la moneda base
  NO invalida nada. Detalle por par en `/tasas/[from]/[to]` (códigos de
  moneda en la URL) con gráfico lineal interactivo
  (`src/components/rate-line-chart.tsx`, SVG puro con crosshair/tooltip);
  las tarjetas de `/tasas` enlazan al detalle y llevan sparkline
  (`src/components/rate-sparkline.tsx`). Series por par con una sola
  consulta: `pairRateSeries()` en `src/lib/rates.ts`. Los dos gráficos van
  en `--color-chart-1`, con rótulos de 11 px; en táctil un toque FIJA el
  tooltip (pointerdown: con el dedo no hay hover) y se suelta tocando fuera
  o con pointercancel. En `/tasas`, «Pares vigentes» e «Historial» (últimos
  15) salen solo de pares entre monedas ACTIVAS (el conversor sigue
  recibiendo todos). `RateForm` acepta `lockPair`: con el par dado no pinta
  selectores; el detalle le pasa solo sus dos monedas y, si alguna está
  oculta, no monta ni el botón «Nueva» ni el drawer y avisa con enlace a
  `/monedas` (el servicio rechaza monedas inactivas). Un par sin registros
  comprueba el inverso (un `findFirst` extra) y usa el `EmptyState` «Este
  par se calcula con su inverso»; la variación es un `Badge` neutro (sin
  verde/rojo) en el `hint` del `StatCard`; «Historial del par» lista los últimos
  30 (`HISTORY_ROWS`) y el gráfico usa todos los puntos.
- **Tasas de elTOQUE** (gadget `eltoqueRates` de Inicio, «Tasas elTOQUE»;
  2026-12-28): tasas del mercado informal, SOLO informativas por decisión del
  usuario — no son `ExchangeRate` ni entran en saldos, métricas o
  conversiones. API v2 de elTOQUE (`/v2/tasas` y `/v2/historico`, 30 días;
  spec en `https://tasas.eltoque.com/static/swagger.json`) con UNA clave por
  instancia, `ELTOQUE_API_KEY`: sin ella el botón de alta sale deshabilitado
  («Sin configurar en el servidor»). Lógica pura y catálogo de monedas
  (`ELTOQUE_RATES`; MLC no está: elTOQUE dejó de publicarla) en
  `src/lib/eltoque-core.ts`, petición en `src/lib/eltoque.ts` y vista en
  `src/components/eltoque-widget.tsx`, todos con tests. La caché es propia y
  en memoria (`src/lib/stale-cache.ts`: 10 min las tasas, 1 h el histórico, y
  sirve el último dato bueno si la API falla), no el Data Cache de Next, que
  cada `revalidatePath("/")` invalidaría. Es el único gadget con su propio
  `<Suspense>`: elTOQUE lento no puede retener Inicio. Citar la fuente en el
  pie es condición de uso de la API: no quitarla.
- **Dashboard**: métricas en `src/lib/metrics.ts` (Prisma) sobre la lógica
  pura testeable de `src/lib/metrics-core.ts` (agrupación mensual y conversión
  a base). Inicio abre con 4 KPIs (`StatCard`): «Saldo total ≈ base»
  (`consolidatedTotalMinor` en `balances-core.ts`, con tests; se muestra «—»
  si falta una tasa; el subtotal por grupo de `/cuentas` usa la misma
  función) e ingresos, gastos y neto del mes con variación y mini-gráfico
  (`buildFlowKpis` en `src/lib/dashboard-kpis.ts`, sobre la serie mensual ya
  cargada: sin consultas nuevas). `latestRatesByCurrency` va con `cache()`
  (Inicio y `dashboardMetrics` la piden en el mismo render). Gráfico mensual
  con barras CSS (`src/components/monthly-bars.tsx`), sin librería de charts.
- **Dashboard personalizable**: preferencias por usuario en
  `User.dashboardPrefs` (JSON serializado; null = defaults). Lógica pura en
  `src/lib/dashboard-prefs.ts` (con tests): secciones fijas + gadgets
  (`widget:<id>` en el orden), normalize tolerante (claves/gadgets inválidos
  fuera, secciones nuevas se añaden al final) — SIEMPRE pasar por
  `normalizeDashboardPrefs` antes de guardar/renderizar. Gadgets:
  `accountCard` (una cuenta, con últimos movimientos y denominaciones de
  caja opcionales), `currencyTotals` (reusa `totalsByCurrency`), `ratePair`
  (sparkline del par; si no hay serie directa se invierte la inversa),
  `incomeCard` (resumen con gráfico de línea y tabs Día/Semana/Mes),
  `activityMap` («Mapa de actividad»: rejilla de puntos semana × día con
  los movimientos de cada día del último año; lógica pura en
  `src/lib/activity-map.ts` con tests, consulta `activityMapData` — solo
  `occurredAt` — y render de servidor en `src/components/activity-map.tsx`,
  que recorta las semanas antiguas según el ancho) y los cuatro de
  compromisos, de solo lectura, en `src/components/commitment-widgets.tsx`:
  `debtsSummary` («Resumen de deudas»), `debtCard` («Tarjeta de deuda»),
  `plansSummary` («Resumen de mensualidades») y `planCard` («Tarjeta de
  mensualidad»). Sus únicos encabezados son «Deudas» / «Mensualidades»:
  NINGÚN encabezado de gadget puede contener «Cuentas» ni «Próximos
  vencimientos» (los E2E localizan esas secciones por su encabezado). Los
  resúmenes leen `openDebtsOverview` / `activePlansOverview` (con `cache()`;
  no mutar sus arrays); las tarjetas, `loadDebtCards` / `loadPlanCards`
  (una consulta por tipo, cualquier estado, sobre `DEBT_CARD_INCLUDE` /
  `PLAN_CARD_INCLUDE` + `toDebtCard` / `toPlanCard`). Sus enlaces abren
  drawers de OTRA página con `panelHref` (`/deudas#panel=nueva-deuda`,
  `/mensualidades#panel=nueva-mensualidad`, `/deudas/<id>#panel=abono`): los
  nombres son literales en `commitment-widgets.tsx` y deben coincidir con
  las constantes de esas páginas (y con `next.config.ts`,
  `mensualidades/panels.ts` y `contactos/[id]/panels.ts`).
  Render en `src/components/dashboard-widgets.tsx` (server). Cada gadget se
  pinta como `<WidgetGuard render={() => XWidget(props)} />`: un try/catch
  que deja «No se pudo cargar» en SU celda en vez de tumbar Inicio (el
  personalizador vive ahí y es la única forma de quitar el gadget que
  falla). Por eso un gadget es un server component asíncrono SIN hooks, que
  espera TODOS sus datos antes de devolver JSX y nunca llama a
  `redirect()`/`notFound()`; una rama nunca devuelve null (`BentoPanel`
  empareja gadgets y nodos por índice): usa `WidgetPlaceholder` o
  `WidgetLoadError`. Las cargas que solo alimentan gadgets pasan por
  `settle()` en `page.tsx` (fallo → null, no excepción). Tipo de gadget
  NUEVO, lista completa: (1) `WIDGET_TYPES`, `WIDGET_TYPE_LABELS`,
  `DEFAULT_WIDGET_SIZE`, `normalizeWidget`, `widgetTypeBlocker`,
  `defaultWidgetDraft`, `widgetDraftIssue` y `widgetLabel` en
  `dashboard-prefs.ts`; (2) sus claves en `dashboardPrefsSchema`
  (`z.object` DESCARTA las que no lista: se perderían al guardar, en web y
  en móvil); (3) propiedad de cada id referenciado en
  `src/lib/services/dashboard-service.ts` (cuentas, monedas, deudas y
  planes; lo ajeno se descarta en silencio); (4) su `case` en el `switch`
  de `src/app/(app)/page.tsx`, exhaustivo: el `default` con `never`
  convierte una rama olvidada en error de compilación; (5) sus campos en
  `WidgetFields` de `dashboard-customizer.tsx` (también exhaustivo); (6) la
  tabla de «Preferencias de Inicio» en `docs/mobile-api.md`. En el schema,
  `rows` es un número libre (normalize deja 0/3/5 y el resto → 3) porque
  un rango ahí rechazaría la operación móvil entera; el tope de gadgets es
  `MAX_WIDGETS`.
  Edición en `src/components/dashboard-customizer.tsx`, un `FormDrawer`
  («Personalizar Inicio»: orden/visibilidad, alta/baja de gadgets y qué
  cuentas lista la sección Cuentas — `accountIds` null = todas; los gadgets
  NO se filtran por eso). Un solo gadget en borrador (`draft`) a la vez;
  «Guardar» queda deshabilitado mientras haya borrador abierto, con el
  motivo escrito en el pie junto al `FormError`; tras guardar `saving`
  sigue en true y se limpia al reabrir. Recibe `debts`, `plans` (los
  cerrados van marcados, solo para rotular un gadget que aún los muestra) y
  `emptySections`. Al ir por portal usa rejillas `sm:`, nunca `@…/main`.
  En escritorio las secciones se reparten en
  filas de 12 columnas respetando el orden del usuario (`packDashboardRows`
  en `src/lib/dashboard-layout.ts`, con tests: ancha + estrecha = 8/4, dos
  iguales = 6/6, sola = 12). Una sección sin datos NO se registra, así no
  deja hueco: por eso la página carga ella misma las cuotas próximas. Los
  gadgets van juntos en la sección «Panel» (`src/components/bento-panel.tsx`,
  reordenables arrastrando el asa en escritorio; el guardado va por
  `runAction` y deshace el orden con un toast si falla): rejilla de 3
  columnas iguales en `@4xl/main` donde pequeño/mediano/grande = 1/2/3 (2
  columnas en `@2xl/main`, con el grande limitado a 2; 1 en móvil; lo fija
  `bento-panel.test.tsx`). Su hueco en escritorio (gap-5) es el de las filas
  de secciones, así 1 y 2 columnas alinean con las celdas 4/12 y 8/12. Sin
  `grid-flow-dense`: se respeta el orden del usuario aunque quede un hueco.
  Cada celda es `@container/widget`: DENTRO de un gadget las variantes son
  `@…/widget:`, nunca `@…/main:` (que no distingue un gadget pequeño de uno
  grande).
- **Rendimiento de navegación**: skeleton global en
  `src/app/(app)/loading.tsx` y uno por sección (el `loading.tsx` de cada
  carpeta, con las siluetas de `src/components/page-skeleton.tsx`: lista en
  rejilla o detalle en dos columnas). Todas las páginas son force-dynamic:
  sin ellos no hay feedback al navegar. Además `experimental.staleTimes.dynamic = 30` en
  `next.config.ts` (el router del cliente reusa la página 30 s). Ese cache
  depende de que TODA server action que mute datos llame `revalidatePath` —
  regla existente, ahora obligatoria.
- **PWA/iOS (añadir a inicio)**: `src/app/manifest.ts` genera
  `/manifest.webmanifest` (standalone, theme/background `#f6f8f8`, el color del lienzo);
  `appleWebApp` + `viewport.themeColor` en `src/app/layout.tsx`. Iconos PNG:
  `src/app/apple-icon.png` (180, Next lo enlaza como apple-touch-icon) y
  `public/icons/icon-{192,512}.png` (manifest, 512 también maskable) — son
  `icon.svg` SIN la esquina redondeada (iOS redondea él mismo y pinta NEGRA
  la transparencia), rasterizados con sharp. El matcher de
  `src/middleware.ts` EXCLUYE manifest.webmanifest, apple-icon.png e
  `/icons/` — Safari los pide sin cookie al añadir a inicio.
- **Contactos** (`/contactos`): las personas de deudas y mensualidades son
  administrables. Servicio `src/lib/services/contact-service.ts`
  (crear/editar/eliminar/fusionar) + `src/app/actions/contact-actions.ts`;
  lógica pura en `src/lib/contacts-core.ts` (con tests: `normalizeContactName`
  sin acentos ni mayúsculas PERO conservando la «ñ» — «Peña» y «Pena» son
  contactos distintos —, construida sobre `normalizeText` de `format.ts` y
  sin literal `/\p{Diacritic}/u` (SyntaxError en WebViews viejos; el módulo
  va en el bundle del cliente); es la clave de IDENTIDAD de
  `isContactNameTaken`, `resolveContactInput`, `mergeNotes` y el servicio.
  `filterContacts` es BÚSQUEDA y usa una clave laxa propia: «pena» sigue
  encontrando «Peña». Además `contactBalances` «me debe / le debo» por
  moneda). Reglas:
  el nombre no se repite al crear ni al renombrar (comparado en JS con
  `normalizeContactName`; NO hay unicidad en BD porque existen duplicados
  antiguos — cada deuda creaba su contacto). En la web `createContact`
  rechaza el nombre repetido y `createDebt`/`createPlan`, cuando solo llega
  `contactName`, REUSAN el existente (`contactIdForName` en el servicio de
  contactos, dentro de la transacción de la deuda/plan; gana el id menor).
  Con id de cliente (móvil: `ids.id` en `contact.create`, `ids.contactId`
  en `debt.create`/`plan.create`) el servidor NUNCA deduplica y crea
  siempre con ese id — el teléfono ya guardó el contacto con él y espera
  reencontrar esa fila en el pull —; los duplicados se arreglan con
  `mergeContacts`.
  `updateContact` es PARCIAL (teléfono/nota ausentes = se conservan, `""` o
  null = se borran) y los límites de `contactSchema` tienen mensaje en
  español (nombre 60, teléfono 30, nota 200). Un contacto CON DEUDAS no se
  elimina (FK Restrict: se eliminan antes o se FUSIONA con otro —
  `mergeContacts` mueve deudas y planes al destino y borra el origen); sus
  mensualidades sueltas y facturas quedan sin contacto. Toda fila que cambia de
  contacto se actualiza con `updatedAt` EXPLÍCITO (el SET NULL de Postgres
  no lo toca y el pull móvil depende de él) y el borrado anota la lápida
  `contact`. Lista con buscador (`contacts-browser.tsx`, filtra en cliente)
  y ficha `/contactos/[id]` con sus deudas, mensualidades e historial y los
  drawers editar · fusionar · nueva deuda · nueva mensualidad (nombres en
  `contactos/[id]/panels.ts`). La lógica de vista de las dos pantallas es
  pura y vive en `src/app/(app)/contactos/contact-view.ts` (con tests):
  `parseContactFilter`, `contactPlanSummary` (planes activos y vencimiento
  más cercano por contacto EFECTIVO), `compareContactsByUrgency`,
  `duplicateNames`, `phoneDigits`, `telHref`, `whatsappHref` y
  `searchContacts`. `/contactos` hace tres consultas fijas (contactos con
  sus deudas, monedas y planes activos con su primera cuota PENDING) y
  ordena por urgencia (vencimiento más cercano primero, vencidas arriba;
  luego mayor pendiente; el resto A–Z). El filtro «Todos / Me deben / Les
  debo» vive en la URL (`?ver=cobrar|pagar`) y se aplica en memoria, así
  los contadores de la cabecera siguen siendo globales. El rótulo «Próxima
  cuota · …» y su tono se resuelven en el SERVIDOR y viajan como texto
  (`ContactsBrowser` es cliente). Tonos: avatar ok = me debe, brand = le
  debo, neutral = nada pendiente; el badge «Le debes» es `accent`, no
  ámbar. Aviso de duplicados: una `Card` con `role="note"` (no un
  encabezado), solo en «Todos», con UN enlace «Revisar» al drawer de
  fusión (`panelHref` + `MERGE_CONTACT_PANEL`) que NO lleva el nombre del
  contacto: cada fila de la lista debe seguir siendo el único enlace con
  ese nombre (E2E). `MergeContactForm`: los candidatos con el mismo nombre
  comparable van primero con el badge «Mismo nombre», y la lista es un
  grupo de radios real (tabindex itinerante, flechas/Inicio/Fin). Ficha:
  sus deudas abiertas van con `compareDebtsByUrgency`, igual que `/deudas`;
  «Movimientos recientes» = los últimos 20 movimientos vinculados al
  contacto por abono o cuota (uno cuya deuda se eliminó pierde el vínculo y
  sale de la lista); el teléfono enlaza con `telHref` (sin enlace si no
  tiene dígitos) y el botón de WhatsApp solo aparece si el teléfono guardado
  empieza por «+» (wa.me necesita el prefijo de país). Las actions de
  deudas, planes y movimientos de abono/cuota revalidan `/contactos` y
  `/(app)/contactos/[id]`. En los formularios de deuda y mensualidad el
  contacto se elige con `ContactPicker` (`src/components/contact-picker.tsx`):
  un campo de texto que sugiere los existentes; NO llama a ninguna action —
  el texto se resuelve con `resolveContactInput` (coincidencia exacta
  normalizada → existente; si no → `contactName`, que `createDebt` /
  `createPlan` crean en la MISMA transacción); con el contacto ya fijado
  (alta desde su ficha) se pinta `FixedContact`. Sus pistas visibles son
  `aria-hidden` y un `role="status"` aparte (sr-only) dice «Se usará un
  contacto existente» / «Se creará un contacto nuevo» — sin el nombre, para
  no re-anunciarlo en cada tecla; el placeholder «Nombre del contacto» es
  contrato E2E. Las filas de deuda y
  mensualidad son compartidas entre las listas y la ficha (`debt-card.tsx`:
  `DebtCard`/`ClosedDebtRow`; `plan-card.tsx`: `PlanCard`/`EndedPlanRow`;
  datos e `include` en `src/lib/debt-cards.ts`): NO traen marco, van
  dentro de UNA `Card padding="none"` con `divide-y`, y `DebtCard` es UN
  solo enlace con todo su texto dentro (así la localizan los E2E). Cada
  archivo exporta `ROW_LINK` (hover + anillo de foco hacia dentro) para las
  filas-enlace de una lista.
- **Drawers**: TODO formulario corto vive en un drawer — hoja inferior
  deslizable en móvil, panel lateral derecho en md+ — salvo el alta de
  movimientos (`FormPopover`, `src/components/form-popover.tsx`: popover
  modal junto al botón en md+ y `FormDrawer` en móvil, con el mismo contexto
  `useFormDrawer`; el lado lo elige `popoverSide`,
  `src/lib/popover-side.ts`),
  el arqueo `/conteo/[id]` y la edición de movimiento, que siguen siendo
  páginas. Piezas: `src/components/ui/drawer.tsx` (vaul) →
  `src/components/form-drawer.tsx` (`FormDrawer` controlado por estado,
  `PanelDrawer` con nombre, `FormDrawerBody`/`FormDrawerFooter`,
  `useFormDrawer`) → `confirm-drawer.tsx` (confirmaciones destructivas,
  siempre hoja inferior). Un `PanelDrawer` se abre con `PanelButton` /
  `openPanel(nombre)` (`src/hooks/use-panel.ts`, estado de módulo) o
  llegando por un enlace `…#panel=<nombre>` (`panelHref`,
  `src/lib/panel-core.ts` con tests): el fragmento es SOLO enlace de entrada
  y se quita al abrir. Las antiguas rutas `/x/nueva` son `redirects()` de
  `next.config.ts` hacia esos fragmentos — ningún enlace interno debe
  apuntar a ellas. El botón Atrás cierra el drawer mediante una entrada
  centinela del historial con la MISMA URL
  (`src/hooks/use-dismiss-on-back.ts`). La página que hospeda un drawer
  carga las opciones de su formulario y se las pasa por props
  (`src/lib/form-options.ts`); una action que cambie esas opciones debe
  revalidar la página ANFITRIONA (`src/lib/revalidate-paths.ts`). Las
  constantes compartidas entre una página servidor y sus componentes
  cliente (nombres de panel) van en un módulo sin "use client". El
  drawer se pinta por portal: dentro NO llegan las variantes `@…/main`
  (maquetación simple, sin rejillas de contenedor).
- **Tickets** (`src/components/ticket.tsx`, con tests; petición del usuario,
  2026-12-29): la pieza que IDENTIFICA una operación en su detalle tiene
  aspecto de recibo: `Ticket` > `TicketStub` (talón con la cifra; mismo
  contrato de DOM que `StatCard`, con quien comparte `StatValue`) >
  `TicketCut` (perforación con muescas) > `TicketBody` con `TicketRow`
  («rótulo ····· valor»; `variant="item"` para renglones con importe) y
  `TicketNote`. Lo llevan el movimiento, la factura (resumen con sus datos, y
  el «Desglose»), la deuda, la «Próxima cuota» y el comprobante. Listas,
  historiales, KPIs y acciones siguen en `Card`/`StatCard`: si todo es ticket,
  nada destaca. Va siempre sobre el lienzo (las muescas se pintan de
  `background`: no meterlo en una tarjeta ni en un drawer) y sin
  `overflow-hidden` (las muescas tapan el borde lateral). El borde en zigzag es
  `.ticket-edge` de `globals.css`: dos capas con la misma máscara CSS.
- **Rejillas y piezas de página** (sobre los primitivos de «Tema»):
  `src/components/content-grid.tsx` — `CardGrid` (teselas 1 → 2 → 3
  columnas; `cols={2}` dentro de un detalle) y `SplitLayout` (principal 8
  + lateral 4, `asideFirst` si el lateral va antes en móvil), ambos con
  las container queries `@…/main`. Además `section.tsx` (`Section` =
  `<section>` + `SectionHeader`, que es como los E2E localizan las
  secciones), `form-field.tsx` (`Field` con el `<label>` ENVOLVIENDO al control y
  `FormError`; los Select de formulario son `SelectTrigger variant="form"
  className="w-full"` y las elecciones excluyentes `Segmented
  layout="fill"`), `entity-avatar.tsx` (iniciales con
  `src/lib/initials.ts`) y `page-skeleton.tsx` (`ListSkeleton` /
  `DetailSkeleton` para los `loading.tsx` de cada sección). `EmptyState`
  acepta `cta` (nodo, gana a `ctaLabel`/`ctaHref`) para abrir un drawer en
  vez de enlazar, `compact` (menos aire, para un vacío DENTRO de una
  tarjeta o un gadget) y `className`; su título sigue siendo un `<p>` y la
  raíz ya no lleva `anim-fade-up` (`PageBody` ya anima). `DueBadge`
  (`src/components/due-badge.tsx`: `dueAt`, `prefix?`, `icon?`) pinta el
  `Badge` con `dueTone(daysUntil(dueAt))` y la frase entera («Próxima cuota
  · En 30 días») como UN nodo de texto; solo en componentes de servidor.
  Animaciones
  solo CSS en `globals.css` (`anim-fade-up`, `anim-stagger`,
  `anim-grow-x`, `press`) con un apagado global para
  `prefers-reduced-motion`.
- **Tema (sistema de diseño v3, 2026-11-26)**: estética de panel
  «analytics»: lienzo gris muy claro (`app`), tarjetas blancas (`card`) con
  borde fino (`line`), SIN sombras ni degradados, y el verde-azul (`brand`)
  como ÚNICO color de acento. La barra lateral sigue en petróleo oscuro (la
  única superficie oscura; pasarla a clara es cambiar solo el bloque
  `--color-sidebar-*`). Fuente Outfit, expuesta como `--font-app` desde
  `src/app/fonts/index.ts` (cambiar de fuente = tocar ese archivo; la variable
  va en `<html>`, no en `<body>`). Tokens Tailwind 4 en `@theme` de
  `src/app/globals.css` — se conservan los NOMBRES heredados con valores
  nuevos. Reglas:
  - **Color**: `text-heading` (títulos y cifras), `text-ink`/`text-ink-soft`
    (cuerpo), `text-muted` (secundario, 4,5:1; `muted-2` es SOLO borde de
    campos vía `border-input`), `text-brand-ink` (acento y enlaces),
    `bg-card`, `bg-subtle` (relleno NEUTRO: pistas, paneles interiores, hover),
    `bg-chip` (tinte de acento: teselas de icono, estados activos),
    `border-line`/`border-line-2`. PROHIBIDO en código nuevo: `bg-white`,
    `text-navy`, `text-brand`, `font-bold`, `bg-muted` (muted es tinta, no
    relleno), degradados, hex a mano y atenuar texto con `opacity-*` (usar
    `Badge`). El dorado ya no decora: ámbar solo en avisos y contadores.
  - **Escala**: tamaños de texto solo `text-[11px]`, `text-xs`, `text-sm`,
    `text-[15px]`, `text-base`, `text-xl`, `text-[22px]`, `text-[28px]`; pesos
    `font-medium` (etiquetas, títulos de fila) y `font-semibold` (encabezados
    y montos); montos con `.money` (cifras tabulares). Radios solo
    `rounded-md|lg|xl|2xl|3xl|full`, y OJO: la escala está REMAPEADA en
    `@theme` (xl = 10 px, 2xl = 12 px, 3xl = 16 px). Foco con `ring-ring`.
  - **Sombras** solo para lo que flota (`shadow-popover|toast|modal`); una
    tarjeta se separa con borde. No poner un token de sombra a `none`
    (invalida el box-shadow entero, anillos incluidos).
  - **Responsive, tres mecanismos con un papel cada uno**: `md:` cambia el
    SHELL (barra lateral vs barra inferior); `dense:` (variante propia: ≥768 px
    Y puntero fino) baja los controles de 44 a 36 px — en táctil se quedan en
    44 px y 16 px de texto en campos para que iOS no haga zoom; las REJILLAS
    de contenido usan container queries sobre la columna (`@container/main` en
    el layout): `@2xl/main:` (~672 px) y `@4xl/main:` (~896 px, principal 8 +
    lateral 4). No usar `lg:`/`xl:` para contenido: con la barra lateral
    abierta el viewport miente (a 1024 px el contenido mide 704 px). Las
    variantes de contenedor no llegan a los portales de Radix.
  - **Primitivos**: `Page`/`PageBody` (`src/components/page.tsx`; ancho
    `full|narrow|form`), `ScreenHeader` plano (`title` = `<h1>`, `subtitle`,
    `backHref` — la flecha solo se pinta en móvil, en escritorio manda el
    breadcrumb —, `leading`, `actions`), `StatCard`/`StatGrid`/`DeltaChip`
    (KPI; su contrato de DOM lo fija `stat-card.test.tsx`), `SectionHeader`
    (`<h2>` real), `Card` (`ui/card.tsx`), `Segmented`/`SegmentedLinks`
    (`ui/segmented.tsx`), `ProgressBar`, `Sparkline`, `buttonVariants()` para
    enlaces con aspecto de botón y `SelectTrigger variant="form"`. Las listas
    son UNA tarjeta con filas divididas (`divide-y divide-line-2`), no una
    tarjeta por fila; siguen como teselas en rejilla cuentas, cajas, pares de
    tasas y denominaciones. Las cifras clave de cada pantalla van en
    `StatCard`, no en la cabecera. Tamaños táctiles, ya dentro del
    primitivo (no repetir `size-11 dense:size-9` en el sitio de uso):
    `Button size="sm"` mide 40 px en táctil con un `::after` que estira el
    área de toque a 44 px (32 px `dense:`) y `size="icon"` 44 px (36
    `dense:`); `Segmented` `sm` 40 px (32 `dense:`) con el mismo `::after`
    en cada opción; `SelectTrigger` chip 44 px (32 `dense:`) y el de
    formulario con texto de 16 px en táctil (14 `dense:`), como `Input`.
    Anillo de foco en `Card interactive` (con offset del color del lienzo),
    en `StatCard` con `href` y en la flecha atrás de `ScreenHeader`, cuyas
    `actions` llevan `ml-auto` (siguen a la derecha al bajar de línea).
    `StatGrid` acepta `stack` (1 columna en móvil). `ui/dropdown-menu.tsx`
    trae ya el marco y los tokens de ítem del sistema: los sitios de uso no
    añaden `rounded-xl border-line`; con `asChild` las clases se concatenan
    SIN tailwind-merge (ver su cabecera), y un menú que abre un drawer
    lleva `modal={false}`.
  - **Gráficos**: una sola serie de acento (`chart-1`), comparación en gris
    (`chart-2`) y contexto en `chart-track`; todo SVG/CSS a mano.
  Componentes base en `src/components/ui/`. Logotipo FE
  («pecera»: F y E partidas por una ola senoidal, verde petróleo arriba/
  blanco bajo el agua, colores de la paleta brand/brand-light/chip; letras =
  contornos de la fuente American Captain convertidos a path con opentype.js,
  sin dependencia de fuente en runtime):
  `src/app/icon.svg` (favicon) y `src/components/brand-mark.tsx`
  (sidebar, cabecera de Inicio en móvil, auth y /compartir; en el sidebar va
  envuelto en un span para
  esquivar el `[&>svg]:size-4` del SidebarMenuButton). Los ids internos del
  SVG (clipPaths/gradiente) son deterministas vía prop `idPrefix` (uno
  distinto por punto de montaje) — useId() rompía la hidratación dentro del
  tooltip Radix del sidebar.
- **Perfil**: `/perfil` (editar nombre/correo y contraseña). Cambiar la
  contraseña invalida las demás sesiones (`invalidateOtherSessions` en
  `src/lib/auth.ts`). Actions en `src/app/actions/profile-actions.ts`. En
  el drawer de contraseña los rótulos son «Nueva contraseña» (pista «Mínimo
  8 caracteres») y «Repetir contraseña», apilados (dos por fila no caben a
  375 px).
- **Pantallas de auth**: `src/app/auth/layout.tsx` es el `<main>` de login
  y registro (fuera de `(app)` no hay `<Page>`). Los dos formularios usan
  `runAction` + `FormError`. Con `ALLOW_REGISTRATION=false`,
  `/auth/registro` muestra «Registro cerrado» y `LoginForm` (prop
  `registrationOpen`) esconde «Regístrate». No añadir texto de ayuda dentro
  del label «Contraseña» del registro: `e2e/auth.setup.ts` lo casa exacto.
- **Iconos de cuenta**: set curado de lucide en `src/lib/account-icons.ts`
  (`getAccountIcon(icon, type)` con fallback por tipo). Selector en el form
  de nueva cuenta y en el drawer «Editar cuenta» de su detalle; el nombre
  kebab se guarda en `Account.icon`. `IconPicker` nombra cada botón «Icono
  <nombre en español>» con `accountIconLabel` (mapa `ICON_LABELS` en
  `src/components/icon-picker.tsx`): un icono nuevo en `ACCOUNT_ICONS`
  necesita su entrada ahí o falla `icon-picker.test.tsx`.
- **shadcn/ui**: infraestructura montada (`components.json`, tokens
  semánticos —background/primary/sidebar-\*— mapeados a la paleta de Caja en
  `@theme`, deps radix-ui/cva/tw-animate-css). Componentes vendorizados:
  sidebar, sheet, tooltip, separator, skeleton, avatar, dropdown-menu,
  breadcrumb y drawer (vaul, única dependencia de UI añadida; re-vestido
  con los tokens); propios con la misma convención: card y segmented.
  REGLA: la UI nueva usa esos componentes; los primitivos escritos a mano
  (Button/Input/Badge/Select) se mantienen.
- **UserMenu** (`src/components/user-menu.tsx`): avatar con iniciales +
  dropdown (Mi perfil / Cerrar sesión) en la cabecera de Inicio, solo móvil
  (`md:hidden`); en escritorio el mismo menú cuelga del bloque de usuario del
  sidebar. Exporta `initials()` (envoltorio de `src/lib/initials.ts`, que
  normaliza a NFC: un «Ángel» descompuesto da «ÁN») y `useLogout()`, el
  ÚNICO camino de cierre de sesión (`UserMenu`, `AppSidebar` y
  `LogoutButton`): va por `runAction`, navega a /auth/login solo si salió
  bien, avisa con un toast si falla y resuelve a true/false. Por eso
  `AppSidebar` necesita `UIProvider` (su test lo envuelve).
- **Navegación**: escritorio = `src/components/app-sidebar.tsx` (Sidebar
  shadcn colapsable a iconos, estado en cookie `sidebar_state`, atajo
  Ctrl/Cmd+B) con los grupos General / Compromisos / Efectivo / Ajustes y el
  bloque de usuario con menú; barra superior con breadcrumb, buscador y
  campana. El
  sidebar NO lleva botón ni entrada «Registrar»: se quitó a petición del
  usuario (2026-11-27) y está PROHIBIDO volver a añadirlo, ni fijo arriba ni
  como ítem de un grupo (lo vigila `app-sidebar.test.tsx`). En escritorio se
  registra por los accesos rápidos de Inicio (Gasto / Ingreso /
  Transferir) y el botón «Registrar» del detalle de cuenta. Móvil =
  `bottom-nav.tsx` (plana, «+» al centro). El layout de `(app)` monta
  SidebarProvider + SidebarInset (que es
  un `<div>`: el `<main>` lo pone cada página con `<Page>`) y la columna de
  contenido `@container/main` (`max-w-6xl`). `/mensualidades`, `/facturas`,
  `/comprobantes` y `/contactos` tienen entrada propia en el sidebar (grupo Compromisos) y en
  `/mas`; en la barra inferior cuelgan de la pestaña Deudas. Las tres
  vistas NO llevan pestañas de sección Deudas | Mensualidades | Contactos
  (`DebtsTabs`): se quitaron a petición del usuario (2026-12-16); en móvil
  se llega a Mensualidades y Contactos desde `/mas`. `/mas` es una página estrecha
  («Más»): `src/app/(app)/mas/menu-sections.tsx` exporta `MENU_SECTIONS`
  (Compromisos · Efectivo · Registros · Ajustes), `MENU_CARD`, `MENU_ROW`,
  `MenuRowText`, `MenuRowChevron` y `MenuSections`; cada grupo es una
  `Section` con UNA `Card` de filas-enlace divididas y descripciones de 36
  caracteres como mucho (lo fija `menu-sections.test.tsx`: no deben partir
  línea a 375 px). «Cuenta» = enlace al perfil + `LogoutButton` como filas
  hermanas (el botón recibe de la página su clase de fila). Breadcrumb
  (`src/components/app-breadcrumb.tsx`, `buildCrumbs` exportada y
  testeada): el `[id]` de cada sección se nombra con `DETAIL_LABELS`
  (Cuenta, Movimiento, Deuda, Mensualidad, Factura, Comprobante, Contacto, Arqueo,
  Moneda) — dice
  QUÉ es; el `<h1>` dice cuál —, y una etiqueta estática (p. ej.
  `/cuentas/archivadas`) gana. `/calculadora` vuelve a `/mas`.

## Gotchas

- Historial y server actions: NUNCA llames a `history.*` ni a
  `router.push/replace` en el mismo tick en que resuelve una server action
  (Next descarta su resultado y vuelve a pedir la página): usa
  `useFormDrawer().close()/closeAndGo()` o difiere con `setTimeout(…, 0)`.
  Tampoco guardes nada propio en `history.state` (Next lo reescribe) ni
  dejes el estado de un drawer en la URL mientras está abierto (`#…` o `?…`
  hacen que Next repita la petición de la página tras cada action).
- vaul inyecta su CSS SIN capa y gana a las utilidades de Tailwind: para
  pisar un estilo suyo (el asa) la clase lleva `!`. `FormDrawer` fija
  `handleOnly` (sin él vaul captura el puntero y rompe los `Select` y la
  selección de texto) y el asa lleva `preventCycle` (sin él un toque en el
  asa cierra con un guardado en curso).
- Tests de componentes: el setup NO limpia el DOM entre tests; cada archivo
  que renderiza lleva `afterEach(cleanup)` o los renders se acumulan. Un
  formulario de drawer se renderiza SIN drawer (el contexto neutro de
  `useFormDrawer` hace que `closeAndGo` sea `router.push`), con mocks de
  `next/navigation`, `@/lib/ui-store` y el módulo de la action. Lo que
  monta un drawer de verdad mockea `@/components/form-drawer` y/o
  `@/components/confirm-drawer` (vaul necesita `matchMedia`, que jsdom no
  trae) — también todo test que renderice `SettleInstallment`, directo o
  vía `PlanCard`. Para probar un `ConfirmDrawer` REAL basta doblar el
  drawer que lo aloja: `vi.mock("@/components/form-drawer", () =>
  import("@/test/form-drawer-double"))`. Los menús de Radix piden polyfill
  de `ResizeObserver` y `scrollIntoView` y se abren con teclado (foco +
  Enter).
- Tests con refresco de página: `createRouterDouble()`
  (`src/test/router-double.tsx`) da `{refresh, Page, settle({changed})}` —
  el mock de `router.refresh` se enchufa a `router.refresh`, el formulario
  se pinta dentro de `<router.Page>{(version) => <Form key={version} />}`
  y `await router.settle({changed})` asienta el refresco con o sin datos
  nuevos. Lo que dispara `refresh()` no puede correr dentro del `act`
  síncrono de `fireEvent` (usar un `act` esperado).
- Tests de servicios (`fake-db`): los que importan `debt-service`,
  `plan-service` u `op-registry` empiezan con `vi.mock("server-only", () =>
  ({}))` y `vi.mock("@/lib/db", () => ({ prisma: {} }))`. En `fake.writes`
  el `lockContacts` del servicio aparece como `"contact.updateMany"`. FKs
  del contacto en el doble: deudas Restrict (P2003), planes SetNull SIN
  tocar `updatedAt`, como en Postgres.
- `@container/main` (layout de (app) y de /compartir) es contenedor de los
  `position: fixed` de dentro: lo flotante va por portal (Radix) o fuera de
  la columna (Toast). Por eso `fadeUp` termina en `transform: none`.
- Los tests E2E localizan por texto, rol y estructura (no hay test ids): al
  tocar marcado, un solo nodo por contenido (nada de copia móvil + copia
  escritorio), encabezados testeados con UN `<section>` ancestro, y monto y
  unidad separados por un espacio real.
- El `Button` de ui/ tiene `type="button"` por defecto — los botones de
  submit en formularios DEBEN llevar `type="submit"` explícito.
- Páginas que leen la BD llevan `export const dynamic = "force-dynamic"`.
- Next 15: `params` y `searchParams` son Promises (usar `await`).
- pnpm 11: los build scripts de deps se aprueban en `pnpm-workspace.yaml`
  (`allowBuilds`), no en package.json.
- Columnas de dinero son Int de 32 bits (`PRISMA_INT_MAX`): límite por monto
  ≈2 147 M unidades menores (≈21,4 M en monedas de 2 decimales).
- Validaciones de saldo/pendiente se releen DENTRO del `$transaction` con
  `ActionError` para abortar (patrón anti doble-envío) — mantenerlo así.
- Neon + Prisma: la URL pooled DEBE llevar `pgbouncer=true` (sin eso, el pool
  se agota con P2024 "Timed out fetching a new connection"). También lleva
  `connection_limit=10&connect_timeout=15`. Desde 2026-11-07
  `src/lib/db.ts` pasa `DATABASE_URL` por `normalizeDatabaseUrl`
  (`src/lib/db-url.ts`, con tests) que AÑADE lo que falte (schema=caja,
  sslmode, connect_timeout=15 y, en hosts `-pooler`, pgbouncer+
  connection_limit) sin pisar lo presente: un env mal copiado en Vercel ya
  no provoca P1001 "Can't reach database server" por el arranque en frío
  (Prisma espera solo 5 s por defecto). El CLI de Prisma (migraciones)
  sigue leyendo la URL cruda del `.env`.
- Cookie de sesión huérfana (ej. tras cambiar de BD): el layout de (app)
  redirige a `/auth/salir` (route handler que borra la cookie) — nunca
  directo a /auth/login, o se produce un bucle con el middleware.
- El entorno reescribe `.env` de vez en cuando (plantilla Neon vieja SIN
  schema=caja ni pgbouncer): hay copia redundante en `.env.local` (la carga
  el runtime de Next). El CLI de Prisma solo lee `.env` — si algo falla,
  restaurar `.env` desde `.env.local`. No crear `prisma/.env` (Prisma aborta
  si duplica variables).
- Config del CLI en `prisma.config.ts` (el bloque `package.json#prisma` está
  deprecado): el seed vive en `migrations.seed`. Con config file Prisma NO
  carga `.env` solo — lo repone el `import "dotenv/config"` de ese archivo
  (dotenv no pisa variables ya definidas, así el override de DATABASE_URL
  y DIRECT_URL en `e2e/setup-db.ts` sigue ganando).
- Playwright E2E (`e2e/`, config en `playwright.config.ts`): BD aislada en
  la MISMA base de Neon pero en el schema `caja_e2e`. `e2e/test-db.ts`
  deriva las URLs de test de `DATABASE_URL`/`DIRECT_URL` del `.env`
  cambiando SOLO el parámetro `schema` (`normalizeDatabaseUrl` respeta un
  schema presente) y `e2e/setup-db.ts` recrea el schema en cada corrida
  (`DROP SCHEMA IF EXISTS "caja_e2e" CASCADE` + `prisma migrate deploy`, sin
  seed: los defaults se crean al registrarse), encadenado en el comando del
  webServer porque este arranca ANTES que globalSetup. Guard duro
  (`assertTestSchema`): aborta si el schema resuelto es `caja`/`public` o no
  es exactamente `caja_e2e`. El webServer recibe las DOS URLs de test
  (`migrate deploy` usa `DIRECT_URL`: sin sobrescribirla iría al schema
  real), más `APP_TIME_ZONE` (igual al `timezoneId` del navegador, para que
  «Vence hoy» no dependa de la hora de la corrida) y
  `ALLOW_REGISTRATION=true`. Proyecto `setup` registra `e2e@caja.test` vía
  /auth/registro y guarda `e2e/.auth/user.json` (storageState) para los
  proyectos desktop y mobile (375×812). `channel: "chrome"` (Chrome del
  sistema): la descarga del Chromium empaquetado da 403 por geo-bloqueo.
  `workers: 1` a propósito (los flujos mutan datos del mismo usuario). El
  schema `caja_e2e` queda en Neon tras la corrida (sirve para inspeccionar
  un fallo) y se borra al empezar la siguiente. En los specs, los Select de
  Radix se abren con `selectOption` de `e2e/helpers.ts`, que casa el rótulo
  del `<label>` de forma EXACTA (por subcadena, «Cuenta» casaba también con
  la ayuda del campo Monto). Los specs entran por
  `/cuentas/nueva`, `/deudas/nueva` y `/mensualidades/nueva`, que hoy
  redirigen al drawer de su lista: por eso los formularios en drawer
  conservan labels, placeholders y nombres de botón. Contactos no tiene
  ruta `/nuevo`: `e2e/contactos.spec.ts` entra por
  `/contactos#panel=nuevo-contacto` (con la lista vacía «Nuevo contacto»
  existe dos veces) y acota a `getByRole("dialog", { name })`; igual
  `e2e/facturas.spec.ts` con `/facturas#panel=nueva-factura`. Diez specs:
  cuenta nueva, registrar gasto, panel de registro (`e2e/registrar-panel.spec.ts`),
  arqueo, deuda con plan, mensualidad suelta
  que pago (`e2e/mensualidad.spec.ts`), factura por pagar (de un monto y con varios gastos), comprobantes, cuenta de control y contactos (dos
  tests). La subida de archivos va a un S3 de mentira en memoria
  (`e2e/fake-storage.ts`, segundo `webServer`, puerto 3012): los E2E nunca
  tocan el bucket real. TODOS, y
  `auth.setup.ts`, importan `test`/`expect` de `e2e/fixtures.ts` (un spec
  nuevo también; `helpers.ts` conserva su import solo de tipos de
  `@playwright/test`): su `page.goto` espera además a que no quede ningún
  `div[hidden][id^="S:"]` — el contenido de un `<Suspense>` que Next manda
  aparte: justo tras cargar convivía un instante con su copia visible y un
  `getByLabel` fallaba por modo estricto (intermitente, en mobile). No se
  afirman conteos de lista ni KPIs agregados: desktop y
  mobile comparten el schema dentro de una corrida. Con un diálogo modal
  abierto (el «Omitir cuota») no se afirma nada sobre la página de detrás:
  queda fuera de las consultas por rol. La config guarda `trace:
  "retain-on-failure"` y saca el stdout del webServer (`stdout: "pipe"`):
  los tiempos de cada petición dicen si un paso lento fue del servidor o
  del cliente.
