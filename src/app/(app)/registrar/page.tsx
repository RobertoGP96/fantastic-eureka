import { Page, PageBody } from "@/components/page";
import { NoAccountsYet, RegisterForm } from "@/components/register-form";
import { ScreenHeader } from "@/components/screen-header";
import { requireSessionUser } from "@/lib/auth";
import { loadRegisterOptions } from "@/lib/form-options";
import { resolveRegisterMode } from "@/lib/register-core";

export const dynamic = "force-dynamic";

// Los accesos de la app abren este mismo formulario en un panel
// (`RegisterTrigger`); la página queda para enlaces directos y otra pestaña.
export default async function RegistrarPage({
  searchParams,
}: {
  searchParams: Promise<{ tipo?: string; cuenta?: string }>;
}) {
  const { tipo, cuenta } = await searchParams;
  const user = await requireSessionUser();
  const options = await loadRegisterOptions(user.id);

  // ?cuenta= solo cuenta si es una cuenta activa del usuario.
  const initialAccountId = options.accounts.some(
    (account) => account.id === cuenta
  )
    ? cuenta
    : undefined;

  return (
    <Page width="form">
      <ScreenHeader
        title="Registrar"
        subtitle="Gasto, ingreso o transferencia"
        // Si se llegó desde una cuenta, la flecha vuelve a ella.
        backHref={initialAccountId ? `/cuentas/${initialAccountId}` : "/"}
      />
      <PageBody>
        {options.accounts.length === 0 ? (
          <NoAccountsYet />
        ) : (
          // Sin <Card> aquí: RegisterForm pinta la suya.
          <RegisterForm
            {...options}
            initialMode={resolveRegisterMode(tipo, options.accounts.length)}
            initialAccountId={initialAccountId}
          />
        )}
      </PageBody>
    </Page>
  );
}
