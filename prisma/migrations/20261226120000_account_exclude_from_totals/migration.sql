-- «Cuenta de control»: lleva su propio saldo e historial, pero no cuenta en
-- los totales generales del usuario (saldo total, ingresos, gastos, neto).
-- ADITIVA e idempotente; las cuentas existentes siguen contando.
ALTER TABLE "Account" ADD COLUMN IF NOT EXISTS "excludeFromTotals" BOOLEAN NOT NULL DEFAULT false;
