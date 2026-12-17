import { Archive } from "lucide-react";
import { CardGrid } from "@/components/content-grid";
import { EmptyState } from "@/components/empty-state";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { requireSessionUser } from "@/lib/auth";
import { listAccountsWithBalances } from "@/lib/balances";
import { AccountCard } from "../account-card";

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
        // Una línea: la explicación (dos frases) va en el cuerpo. Sin
        // archivadas, el vacío de abajo ya lo dice todo.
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
            <p className="text-sm text-muted">
              Conservan su historial y no aparecen al registrar movimientos.
              Entra en una para activarla de nuevo.
            </p>
            <CardGrid>
              {accounts.map((account) => (
                <AccountCard key={account.id} account={account} />
              ))}
            </CardGrid>
          </>
        )}
      </PageBody>
    </Page>
  );
}
