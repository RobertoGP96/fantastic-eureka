"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TILE_TONE, planIcon, planTone } from "@/lib/commitment-tones";
import type { DueTone } from "@/lib/plans-core";
import { cn } from "@/lib/utils";

// Aviso ya resuelto en el servidor (toInstallmentNotices): este componente es
// cliente y calcular aquí «Vence hoy» dependería de la zona del navegador.
export interface InstallmentNotice {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  amountText: string;
  dueText: string;
  /** El dinero entra o sale (COLLECT | PAY): decide la flecha y el color de la fila. */
  kind: string;
  source: "installment" | "invoice";
  /** Urgencia en tres niveles, la misma del badge de las listas. */
  dueTone: DueTone;
  overdue: boolean;
}

const TRIGGER_CLASS =
  "relative flex size-10 items-center justify-center rounded-xl text-ink-soft transition-colors hover:bg-subtle hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dense:size-9";

/** Silueta de la campana mientras llega la consulta (Suspense del layout). */
export function NotificationsBellFallback() {
  return (
    <span aria-hidden="true" className={TRIGGER_CLASS}>
      <Bell className="size-[18px] opacity-50" />
    </span>
  );
}

/** Campana con las cuotas y facturas por vencer o vencidas. */
export function NotificationsBell({ items }: { items: InstallmentNotice[] }) {
  const overdueCount = items.filter((item) => item.overdue).length;
  const hasInvoices = items.some((item) => item.source === "invoice");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={
            items.length === 0
              ? "Notificaciones"
              : `Notificaciones: ${items.length} ${
                  items.length === 1 ? "vencimiento" : "vencimientos"
                }`
          }
          className={TRIGGER_CLASS}
        >
          <Bell className="size-[18px]" />
          {items.length > 0 && (
            // Vencidas en rojo; por vencer en ámbar con tinta oscura (el
            // blanco sobre dorado no llegaba a 4,5:1).
            <span
              className={`absolute -top-0.5 -right-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-semibold ring-2 ring-background ${
                overdueCount > 0
                  ? "bg-danger text-white"
                  : "bg-gold text-heading"
              }`}
            >
              {items.length > 9 ? "9+" : items.length}
            </span>
          )}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="max-h-[70vh] w-[300px] overflow-y-auto"
      >
        <DropdownMenuLabel className="text-sm font-semibold text-heading">
          Próximos vencimientos
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {items.length === 0 ? (
          <div className="px-3 py-5 text-center text-sm text-muted">
            Sin vencimientos en los próximos días.
          </div>
        ) : (
          items.map((item) => {
            const KindIcon = planIcon(item.kind);
            return (
              <DropdownMenuItem key={item.id} asChild>
                <Link href={item.href} className="items-start gap-2.5 py-2">
                  {/* El ítem del menú pinta en gris todo svg sin clase de
                      color: el `!` le devuelve al icono el tono de su
                      tesela. */}
                  <span
                    className={cn(
                      "mt-0.5 flex size-9 flex-none items-center justify-center rounded-xl [&_svg]:text-current!",
                      TILE_TONE[planTone(item.kind, { overdue: item.overdue })]
                    )}
                  >
                    <KindIcon className="size-[18px]" />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium text-heading">
                      {item.title}
                    </span>
                    {/* font-normal: el ítem del menú viene en font-medium y
                        esta línea es secundaria, como el subtítulo de las
                        listas. */}
                    <span className="truncate text-xs font-normal text-muted">
                      {item.subtitle}
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="money text-xs font-semibold text-heading">
                        {item.amountText}
                      </span>
                      <Badge variant={item.dueTone}>{item.dueText}</Badge>
                    </span>
                  </span>
                </Link>
              </DropdownMenuItem>
            );
          })
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link
            href="/mensualidades"
            className="justify-center text-xs font-semibold text-brand-ink"
          >
            Ver mensualidades
          </Link>
        </DropdownMenuItem>
        {hasInvoices && (
          <DropdownMenuItem asChild>
            <Link
              href="/facturas"
              className="justify-center text-xs font-semibold text-brand-ink"
            >
              Ver facturas
            </Link>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
