import Link from "next/link";
import { EntityAvatar } from "@/components/entity-avatar";
import { LogoutButton } from "@/components/logout-button";
import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import { Card } from "@/components/ui/card";
import { requireSessionUser } from "@/lib/auth";
import {
  MENU_CARD,
  MENU_ROW,
  MenuRowChevron,
  MenuRowText,
  MenuSections,
} from "./menu-sections";

export const dynamic = "force-dynamic";

// Índice del móvil (la pestaña «Más» de la barra inferior). Columna estrecha:
// en escritorio se lee como una pantalla de ajustes, no como un panel.
export default async function MasPage() {
  const user = await requireSessionUser();

  return (
    <Page width="narrow">
      <ScreenHeader title="Más" subtitle="Herramientas, ajustes y tu cuenta" />
      <PageBody>
        <MenuSections />

        <Section title="Cuenta">
          {/* El enlace al perfil y el botón de cerrar sesión son filas
              HERMANAS de la misma tarjeta (un botón dentro de un <a> no es
              válido). */}
          <Card padding="none" className={MENU_CARD}>
            <Link href="/perfil" className={MENU_ROW}>
              <EntityAvatar name={user.name} tone="brand" />
              <MenuRowText
                title={user.name}
                description={`Editar perfil · ${user.email}`}
              />
              <MenuRowChevron />
            </Link>
            <LogoutButton className={MENU_ROW} />
          </Card>
        </Section>
      </PageBody>
    </Page>
  );
}
