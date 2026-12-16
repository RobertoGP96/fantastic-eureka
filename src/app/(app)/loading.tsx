import { Page, PageBody } from "@/components/page";
import { ScreenHeaderSkeleton } from "@/components/screen-header";
import { ListCard, ListRow } from "@/components/ui/list";
import { Skeleton } from "@/components/ui/skeleton";

// Fallback instantáneo para TODA navegación dentro de (app): sin él, con
// páginas force-dynamic el usuario no ve nada hasta que terminan las
// consultas a la BD.
//
// Silueta NEUTRA a propósito (cabecera + una lista): este esqueleto sirve
// igual a un panel, a un detalle y a un formulario estrecho, y una fila de
// KPIs con gráfico hacía que las pantallas que no los tienen dieran un salto
// al llegar. Se arma con los mismos primitivos que las páginas (Page,
// PageBody, ListCard, ListRow) para que no se desvíe de ellas.
const ROWS = ["w-36", "w-44", "w-28", "w-40", "w-32"] as const;

export default function Loading() {
  return (
    <Page>
      <ScreenHeaderSkeleton />
      {/* Sin animación de entrada: el esqueleto aparece al instante y la
          página real ya trae la suya. Con `!` porque .anim-fade-up no vive
          en una capa de Tailwind y le ganaría a `animate-none`. */}
      <PageBody className="animate-none!">
        <span role="status" className="sr-only">
          Cargando…
        </span>
        <ListCard aria-hidden="true">
          {ROWS.map((width) => (
            <ListRow key={width}>
              <Skeleton className="size-9 flex-none rounded-xl" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className={`h-3.5 max-w-full ${width}`} />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-4 w-16 flex-none" />
            </ListRow>
          ))}
        </ListCard>
      </PageBody>
    </Page>
  );
}
