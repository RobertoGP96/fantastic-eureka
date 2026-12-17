import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireSessionUser } from "@/lib/auth";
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

  const tx = await prisma.transaction.findFirst({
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
  if (!tx) notFound();

  return <MovementDetail tx={tx} />;
}
