import { Page, PageBody } from "@/components/page";
import { ScreenHeader } from "@/components/screen-header";
import { SectionHeader } from "@/components/section-header";
import { InitialsAvatar } from "@/components/icon-tile";
import { LogoutButton } from "@/components/logout-button";
import { ListCard, ListRow } from "@/components/ui/list";
import { requireSessionUser } from "@/lib/auth";
import { MenuRowChevron, MenuRowText, MenuSections } from "./menu-sections";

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

        <section>
          <SectionHeader title="Cuenta" />
          {/* El enlace al perfil y el botón de cerrar sesión son filas
              HERMANAS de la misma tarjeta (un botón dentro de un <a> no es
              válido). */}
          <ListCard>
            <ListRow href="/perfil">
              <InitialsAvatar name={user.name} tone="accent" />
              <MenuRowText
                title={user.name}
                description={`Editar perfil · ${user.email}`}
              />
              <MenuRowChevron />
            </ListRow>
            <LogoutButton />
          </ListCard>
        </section>
      </PageBody>
    </Page>
  );
}
