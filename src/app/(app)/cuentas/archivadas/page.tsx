import { Archive } from "lucide-react";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { EmptyState } from "@/components/empty-state";
import { requireSessionUser } from "@/lib/auth";
import { listAccountsWithBalances } from "@/lib/balances";
import { AccountCard, AccountGrid } from "../account-card";

export const dynamic = "force-dynamic";

export default async function CuentasArchivadasPage() {
  const user = await requireSessionUser();
  const accounts = (
    await listAccountsWithBalances(user.id, { includeArchived: true })
  ).filter((account) => account.archived);

  return (
    <Page>
      <ScreenHeader
        title="Cuentas archivadas"
        // Sin archivadas, el vacío de abajo ya lo explica: no se repite.
        subtitle={
          accounts.length > 0
            ? `${accounts.length} ${
                accounts.length === 1
                  ? "cuenta archivada"
                  : "cuentas archivadas"
              }`
            : undefined
        }
        backHref="/cuentas"
      />

      <PageBody>
        {accounts.length === 0 ? (
          <EmptyState
            icon={Archive}
            title="Sin cuentas archivadas"
            description="Cuando archives una cuenta desde su detalle, aparecerá aquí con su historial intacto."
          />
        ) : (
          <>
            {/* La explicación va en el cuerpo: el subtítulo es de una línea. */}
            <p className="text-sm text-muted">
              Conservan su historial y no aparecen al registrar movimientos.
              Entra en una para activarla de nuevo.
            </p>
            <AccountGrid>
              {accounts.map((account) => (
                <AccountCard key={account.id} account={account} />
              ))}
            </AccountGrid>
          </>
        )}
      </PageBody>
    </Page>
  );
}
