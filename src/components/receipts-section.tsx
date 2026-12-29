import { Paperclip } from "lucide-react";
import { PanelDrawer } from "@/components/form-drawer";
import { PanelButton } from "@/components/panel-button";
import { ReceiptForm } from "@/components/receipt-form";
import { ReceiptRow, type ReceiptRowData } from "@/components/receipt-row";
import { Section } from "@/components/section";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { ReceiptFormOptions } from "@/lib/receipts";

const ATTACH_PANEL = "adjuntar-comprobante";

/**
 * «Comprobantes» de una factura o de un movimiento: los adjuntos y el drawer
 * para añadir otro, nuevo o ya guardado.
 */
export function ReceiptsSection({
  target,
  receipts,
  options,
  className,
}: {
  target: { kind: "invoice" | "transaction"; id: string };
  receipts: ReceiptRowData[];
  options: ReceiptFormOptions;
  className?: string;
}) {
  const attached = new Set(receipts.map((receipt) => receipt.id));
  return (
    <>
      <Section
        title="Comprobantes"
        className={className}
        action={
          <PanelButton
            panel={ATTACH_PANEL}
            className={buttonVariants({ variant: "ghost", size: "sm" })}
          >
            <Paperclip className="size-3.5" />
            Adjuntar
          </PanelButton>
        }
      >
        {receipts.length === 0 ? (
          <Card className="py-4 text-center text-sm text-muted">
            Sin comprobantes adjuntos.
          </Card>
        ) : (
          <Card padding="none" className="divide-y divide-line-2 overflow-hidden">
            {receipts.map((receipt) => (
              <ReceiptRow key={receipt.id} receipt={receipt} />
            ))}
          </Card>
        )}
      </Section>
      <PanelDrawer panel={ATTACH_PANEL} title="Adjuntar comprobante">
        <ReceiptForm
          target={target}
          filesEnabled={options.filesEnabled}
          saved={options.saved.filter((option) => !attached.has(option.id))}
        />
      </PanelDrawer>
    </>
  );
}
