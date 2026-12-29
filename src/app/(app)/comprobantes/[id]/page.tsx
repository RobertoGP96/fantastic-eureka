import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, FileText, Pencil } from "lucide-react";
import { DeleteEntityButton } from "@/components/delete-entity-button";
import { PanelDrawer } from "@/components/form-drawer";
import { Page, PageBody } from "@/components/page";
import { PanelButton } from "@/components/panel-button";
import { ReceiptForm } from "@/components/receipt-form";
import { ReceiptRemoveButton } from "@/components/receipt-remove-button";
import { ScreenHeader } from "@/components/screen-header";
import { Section } from "@/components/section";
import {
  Ticket,
  TicketBody,
  TicketCut,
  TicketNote,
  TicketRow,
} from "@/components/ticket";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { requireSessionUser } from "@/lib/auth";
import { toLocalDateISO } from "@/lib/dates";
import { prisma } from "@/lib/db";
import { fmtDate, fmtMinor } from "@/lib/format";
import { fmtFileSize } from "@/lib/receipt-file";
import { receiptFileLabel, receiptTitle } from "@/lib/receipts-core";
import { txTitle } from "@/lib/tx-rows";
import { EDIT_RECEIPT_PANEL } from "../panels";

export const dynamic = "force-dynamic";

const CURRENCY = { select: { code: true, decimalPlaces: true } } as const;
const INVOICE = {
  select: { id: true, description: true, totalMinor: true, currency: CURRENCY },
} as const;

export default async function ComprobantePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;
  const receipt = await prisma.receipt.findFirst({
    where: { id, userId: user.id },
    include: {
      links: {
        include: {
          invoice: INVOICE,
          invoicePayment: {
            select: { amountMinor: true, invoice: INVOICE },
          },
          transaction: {
            include: {
              account: { select: { name: true } },
              counterAccount: { select: { name: true } },
              currency: CURRENCY,
              category: { select: { name: true } },
            },
          },
        },
      },
    },
  });
  if (!receipt) notFound();

  const title = receiptTitle(receipt);
  const fileUrl = receipt.fileKey ? `/api/comprobantes/${receipt.id}` : null;
  const isPdf = receipt.fileType === "application/pdf";

  // Cada vínculo es de UN tipo: factura, pago sin movimiento o movimiento.
  const links = receipt.links.flatMap((link) => {
    if (link.invoicePayment) {
      const { invoice, amountMinor } = link.invoicePayment;
      return {
        id: link.id,
        href: `/facturas/${invoice.id}`,
        title: invoice.description,
        subtitle: `Pago de factura · ${fmtMinor(amountMinor, invoice.currency)}`,
        removable: false,
      };
    }
    if (link.invoice) {
      return {
        id: link.id,
        href: `/facturas/${link.invoice.id}`,
        title: link.invoice.description,
        subtitle: `Factura · ${fmtMinor(link.invoice.totalMinor, link.invoice.currency)}`,
        removable: true,
      };
    }
    if (link.transaction) {
      const tx = link.transaction;
      return {
        id: link.id,
        href: `/movimientos/${tx.id}`,
        title: txTitle(tx),
        subtitle: `Movimiento · ${fmtMinor(tx.amountMinor, tx.currency)} · ${fmtDate(tx.occurredAt)}`,
        removable: true,
      };
    }
    return [];
  });

  return (
    <Page>
      <ScreenHeader
        title={title}
        subtitle={`Comprobante · ${fmtDate(receipt.issuedAt)}`}
        backHref="/comprobantes"
        actions={
          <PanelButton
            panel={EDIT_RECEIPT_PANEL}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Pencil className="size-3.5" />
            Editar
          </PanelButton>
        }
      />
      <PageBody>
        <div className="grid grid-cols-1 gap-5 @4xl/main:grid-cols-12 @4xl/main:items-start">
          <Ticket className="mx-auto w-full max-w-lg @4xl/main:col-span-5 @4xl/main:max-w-none">
            {fileUrl && (
              <>
                {isPdf ? (
                  <div className="flex flex-col items-center gap-2 px-4 pt-8 pb-4 text-center">
                    <FileText className="size-8 text-brand-ink" />
                    <span className="max-w-full truncate text-sm font-medium text-heading">
                      {receipt.fileName}
                    </span>
                  </div>
                ) : (
                  // Sin next/image: el archivo es privado y va con la sesión;
                  // el optimizador lo pediría sin ella.
                  <div className="px-4 pt-4 pb-3">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={fileUrl}
                      alt={`Foto del comprobante ${title}`}
                      className="max-h-[70vh] min-h-48 w-full rounded-lg bg-subtle object-contain"
                    />
                  </div>
                )}
                <TicketCut />
              </>
            )}
            <TicketBody>
              <TicketRow label="Fecha">{fmtDate(receipt.issuedAt)}</TicketRow>
              {receipt.reference && (
                <TicketRow label="Referencia">{receipt.reference}</TicketRow>
              )}
              <TicketRow label="Archivo">
                {fileUrl
                  ? `${receiptFileLabel(receipt.fileType)}${
                      receipt.fileSize
                        ? ` · ${fmtFileSize(receipt.fileSize)}`
                        : ""
                    }`
                  : "Sin archivo"}
              </TicketRow>
              {fileUrl && (
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "mt-1 w-full",
                  })}
                >
                  <ExternalLink className="size-3.5" />
                  {isPdf ? "Abrir PDF" : "Ver a tamaño completo"}
                </a>
              )}
            </TicketBody>
            {receipt.note && (
              <TicketBody>
                <TicketNote>{receipt.note}</TicketNote>
              </TicketBody>
            )}
          </Ticket>

          <div className="flex min-w-0 flex-col gap-5 @4xl/main:col-span-7">
            <Section title="Vinculado a">
              {links.length === 0 ? (
                <Card className="py-4 text-center text-sm text-muted">
                  Sin vincular. Adjúntalo desde una factura o un movimiento.
                </Card>
              ) : (
                <Card
                  padding="none"
                  className="divide-y divide-line-2 overflow-hidden"
                >
                  {links.map((link) => (
                    <div key={link.id} className="flex items-center pr-2">
                      <Link
                        href={link.href}
                        className="min-w-0 flex-1 px-4 py-3 transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
                      >
                        <div className="truncate text-sm font-medium text-heading">
                          {link.title}
                        </div>
                        <div className="truncate text-xs text-muted">
                          {link.subtitle}
                        </div>
                      </Link>
                      {link.removable && (
                        <ReceiptRemoveButton
                          kind="link"
                          targetId={link.id}
                          label={`Quitar el vínculo con ${link.title}`}
                        />
                      )}
                    </div>
                  ))}
                </Card>
              )}
            </Section>
            <div>
              <DeleteEntityButton kind="receipt" targetId={receipt.id} />
            </div>
          </div>
        </div>
      </PageBody>

      <PanelDrawer panel={EDIT_RECEIPT_PANEL} title="Editar comprobante">
        <ReceiptForm
          filesEnabled={false}
          receipt={{
            id: receipt.id,
            reference: receipt.reference ?? "",
            note: receipt.note ?? "",
            issuedAt: toLocalDateISO(receipt.issuedAt),
            hasFile: receipt.fileKey !== null,
          }}
        />
      </PanelDrawer>
    </Page>
  );
}
