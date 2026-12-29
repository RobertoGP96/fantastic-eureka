import { FileCheck, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ReceiptForm } from "@/components/receipt-form";
import { ReceiptRow } from "@/components/receipt-row";
import { ScreenHeader } from "@/components/screen-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedLinks } from "@/components/ui/segmented";
import { requireSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { RECEIPT_OPTION_SELECT } from "@/lib/receipts";
import { fileStorage } from "@/lib/storage";
import { NEW_RECEIPT_PANEL } from "./panels";

export const dynamic = "force-dynamic";

const FILTERS = [
  { value: "todos", label: "Todos", href: "/comprobantes" },
  {
    value: "sin-vincular",
    label: "Sin vincular",
    href: "/comprobantes?ver=sin-vincular",
  },
] as const;

export default async function ComprobantesPage({
  searchParams,
}: {
  searchParams: Promise<{ ver?: string }>;
}) {
  const user = await requireSessionUser();
  const onlyLoose = (await searchParams).ver === "sin-vincular";

  // El filtro se aplica en memoria: el contador de la cabecera es global.
  const receipts = await prisma.receipt.findMany({
    where: { userId: user.id },
    select: { ...RECEIPT_OPTION_SELECT, _count: { select: { links: true } } },
    orderBy: [{ issuedAt: "desc" }, { createdAt: "desc" }],
  });
  const loose = receipts.filter((receipt) => receipt._count.links === 0);
  const visible = onlyLoose ? loose : receipts;

  return (
    <Page>
      <ScreenHeader
        title="Comprobantes"
        subtitle={
          loose.length === 0
            ? "Fotos, PDF y referencias de tus pagos"
            : `${loose.length} sin vincular`
        }
        backHref="/mas"
        actions={
          <PanelButton
            panel={NEW_RECEIPT_PANEL}
            aria-label="Nuevo comprobante"
            className={buttonVariants({ size: "sm" })}
          >
            <Plus className="size-3.5" />
            Nuevo
          </PanelButton>
        }
      />

      <PageBody>
        {receipts.length === 0 ? (
          <EmptyState
            icon={FileCheck}
            title="Sin comprobantes guardados"
            description="Guarda la foto, el PDF o la referencia de un pago y vincúlalo a facturas y movimientos."
            cta={
              <PanelButton panel={NEW_RECEIPT_PANEL} className={buttonVariants()}>
                Nuevo comprobante
              </PanelButton>
            }
          />
        ) : (
          <>
            <SegmentedLinks
              ariaLabel="Filtrar comprobantes"
              options={FILTERS}
              current={onlyLoose ? "sin-vincular" : "todos"}
              className="self-start"
            />
            {visible.length === 0 ? (
              <Card className="py-6 text-center text-sm text-muted">
                Todos tus comprobantes están vinculados.
              </Card>
            ) : (
              <Card
                padding="none"
                className="divide-y divide-line-2 overflow-hidden"
              >
                {visible.map((receipt) => (
                  <ReceiptRow
                    key={receipt.id}
                    receipt={receipt}
                    trailing={
                      receipt._count.links === 0 && <Badge>Sin vincular</Badge>
                    }
                  />
                ))}
              </Card>
            )}
          </>
        )}
      </PageBody>

      <PanelDrawer
        panel={NEW_RECEIPT_PANEL}
        title="Nuevo comprobante"
        description="Puedes vincularlo después desde una factura o un movimiento."
      >
        <ReceiptForm filesEnabled={fileStorage() !== null} />
      </PanelDrawer>
    </Page>
  );
}
