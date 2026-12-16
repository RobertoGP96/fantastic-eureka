import Link from "next/link";
import type { ReactNode } from "react";
import { IconTile } from "@/components/icon-tile";
import { Badge } from "@/components/ui/badge";
import { getAccountIcon } from "@/lib/account-icons";
import type { AccountWithBalance } from "@/lib/balances";
import { fmtMinor } from "@/lib/format";
import { ACCOUNT_TYPE_LABELS, type AccountType } from "@/lib/domain";
import { cn } from "@/lib/utils";

/**
 * Rejilla de teselas de cuenta, la misma en /cuentas (una por grupo) y en
 * /cuentas/archivadas: 1 columna en móvil, 2 y 3 según el ancho REAL de la
 * columna de contenido. grid-cols-1 explícito: la columna implícita (auto)
 * crecía hasta el nombre más largo y la página desbordaba.
 */
export function AccountGrid({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-3 @2xl/main:grid-cols-2 @4xl/main:grid-cols-3",
        className
      )}
    >
      {children}
    </div>
  );
}

// Tesela de una cuenta (/cuentas y /cuentas/archivadas). Es UN solo enlace
// con nombre, tipo · moneda y saldo: los tests E2E localizan la cuenta así.
export function AccountCard({ account }: { account: AccountWithBalance }) {
  const negative = account.balanceMinor < 0;
  return (
    <Link
      href={`/cuentas/${account.id}`}
      className="flex min-w-0 items-center gap-3 rounded-2xl border border-line bg-card p-4 transition-colors hover:border-brand-soft focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
    >
      {/* Icono de 20 px, como la tarjeta de cuenta de Inicio. */}
      <IconTile
        icon={getAccountIcon(account.icon, account.type)}
        size="md"
        tone={account.archived ? "neutral" : "accent"}
        className="[&_svg]:size-5"
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <span className="truncate text-sm font-medium text-heading">
            {account.name}
          </span>
          {account.archived && <Badge className="flex-none">Archivada</Badge>}
        </div>
        <div className="truncate text-xs text-muted">
          {ACCOUNT_TYPE_LABELS[account.type as AccountType] ?? account.type} ·{" "}
          {account.currency.code}
        </div>
      </div>
      <div
        className={`money flex-none text-[15px] font-semibold whitespace-nowrap ${
          negative ? "text-danger" : "text-heading"
        }`}
      >
        {fmtMinor(account.balanceMinor, account.currency)}
      </div>
    </Link>
  );
}
