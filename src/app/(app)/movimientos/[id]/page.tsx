import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
import { ReceiptsSection } from "@/components/receipts-section";
import { loadReceiptFormOptions, RECEIPT_OPTION_SELECT } from "@/lib/receipts";
import { MovementDetail } from "./movement-detail";

export const dynamic = "force-dynamic";

// La página solo lee el movimiento; la vista vive en movement-detail.tsx.
export default async function MovimientoDetallePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const user = await requireSessionUser();
  const { id } = await params;

  const transaction = prisma.transaction.findFirst({
    where: { id, userId: user.id },
    include: {
      account: {
        select: { id: true, name: true, type: true, archived: true },
      },
      counterAccount: {
        select: {
          id: true,
          name: true,
          currency: { select: { code: true, decimalPlaces: true } },
        },
      },
      currency: { select: { code: true, decimalPlaces: true } },
      counterCurrency: { select: { code: true, decimalPlaces: true } },
      category: { select: { name: true } },
      cashCount: { select: { id: true } },
      debtPayment: {
        include: {
          debt: { include: { contact: { select: { id: true, name: true } } } },
        },
      },
      receiptLinks: { select: { receipt: { select: RECEIPT_OPTION_SELECT } } },
      invoicePayment: {
        select: {
          invoice: {
            select: {
              id: true,
              description: true,
              direction: true,
              status: true,
              contact: { select: { id: true, name: true } },
              _count: { select: { items: true } },
            },
          },
        },
      },
      installment: {
        include: {
          plan: {
            include: {
              contact: { select: { id: true, name: true } },
              debt: {
                include: { contact: { select: { id: true, name: true } } },
              },
            },
          },
        },
      },
      denominationLines: {
        include: {
          denomination: { select: { valueMinor: true, kind: true } },
          account: { select: { id: true, name: true } },
        },
      },
    },
  });
  const [tx, options] = await Promise.all([
    transaction,
    loadReceiptFormOptions(user.id),
  ]);
  if (!tx) notFound();

  return (
    <MovementDetail
      tx={tx}
      receipts={
        <ReceiptsSection
          target={{ kind: "transaction", id: tx.id }}
          receipts={tx.receiptLinks.map((link) => link.receipt)}
          options={options}
        />
      }
    />
  );
}
