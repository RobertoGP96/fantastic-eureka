import type { ReactNode } from "react";
import Link from "next/link";
import {
  ChevronRight,
  FileText,
  Hash,
  ImageIcon,
  type LucideIcon,
} from "lucide-react";
import { ROW_LINK } from "@/components/debt-card";
import {
  toReceiptOption,
  type ReceiptOption,
} from "@/lib/receipts-core";
import { cn } from "@/lib/utils";

export type ReceiptRowData = Parameters<typeof toReceiptOption>[0];

/** Icono según lo que guarda: foto, PDF o solo la referencia. */
export function receiptIcon(fileType: string | null): LucideIcon {
  if (!fileType) return Hash;
  return fileType === "application/pdf" ? FileText : ImageIcon;
}

export function ReceiptTile({ fileType }: { fileType: string | null }) {
  const Icon = receiptIcon(fileType);
  return (
    <span
      aria-hidden="true"
      className="flex size-9 flex-none items-center justify-center rounded-xl bg-chip text-brand-ink"
    >
      <Icon className="size-[18px]" />
    </span>
  );
}

/**
 * Fila de un comprobante, UN enlace a su detalle. Sin marco: va dentro de una
 * `Card padding="none"` con `divide-y`.
 */
export function ReceiptRow({
  receipt,
  trailing,
}: {
  receipt: ReceiptRowData;
  trailing?: ReactNode;
}) {
  const { id, title, subtitle }: ReceiptOption = toReceiptOption(receipt);
  return (
    <Link
      href={`/comprobantes/${id}`}
      className={cn("flex items-center gap-3 px-4 py-3", ROW_LINK)}
    >
      <ReceiptTile fileType={receipt.fileType} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-heading">{title}</div>
        <div className="truncate text-xs text-muted">{subtitle}</div>
      </div>
      {trailing}
      <ChevronRight className="size-4 flex-none text-muted" />
    </Link>
  );
}
