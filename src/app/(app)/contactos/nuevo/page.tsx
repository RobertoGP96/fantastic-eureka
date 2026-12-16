import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { Card } from "@/components/ui/card";
import { requireSessionUser } from "@/lib/auth";
import { NewContactForm } from "./new-contact-form";

export const dynamic = "force-dynamic";

export default async function NuevoContactoPage() {
  // Sin consultas propias, pero la sesión se valida igual que en el resto.
  await requireSessionUser();

  return (
    <Page width="form">
      <ScreenHeader
        title="Nuevo contacto"
        subtitle="La persona detrás de una deuda o una mensualidad"
        backHref="/contactos"
      />
      <PageBody>
        <Card>
          <NewContactForm />
        </Card>
      </PageBody>
    </Page>
  );
}
