import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { Card } from "@/components/ui/card";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { PlanForm } from "./plan-form";

export const dynamic = "force-dynamic";

export default async function NuevaMensualidadPage({
  searchParams,
}: {
  searchParams: Promise<{ contacto?: string | string[] }>;
}) {
  const user = await requireSessionUser();
  const { contacto } = await searchParams;
  const [contacts, currencies, accounts] = await Promise.all([
    prisma.contact.findMany({
      where: { userId: user.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.currency.findMany({
      where: { userId: user.id, active: true },
      orderBy: [{ isBase: "desc" }, { code: "asc" }],
      select: { id: true, code: true },
    }),
    prisma.account.findMany({
      where: { userId: user.id, archived: false },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, currencyId: true },
    }),
  ]);

  // ?contacto=<id> llega desde el detalle de un contacto («+ Nueva
  // mensualidad»). Solo vale si es uno de SUS contactos: un id ajeno o
  // borrado se ignora y el formulario abre en «Sin contacto».
  const preselected =
    contacts.find((contact) => contact.id === contacto) ?? null;

  return (
    <Page width="form">
      <ScreenHeader
        title="Nueva mensualidad"
        subtitle="Renta, suscripciones y cuotas fijas"
        // Quien vino desde un contacto vuelve a él, no a la lista.
        backHref={
          preselected ? `/contactos/${preselected.id}` : "/mensualidades"
        }
      />
      <PageBody>
        <Card>
          <PlanForm
            contacts={contacts}
            currencies={currencies}
            accounts={accounts}
            defaultContactId={preselected?.id ?? null}
          />
        </Card>
      </PageBody>
    </Page>
  );
}
