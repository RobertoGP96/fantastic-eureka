"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarClock, Phone, Search, X } from "lucide-react";
import { EntityAvatar } from "@/components/entity-avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { DueTone } from "@/lib/plans-core";
import { searchContacts } from "./contact-view";

export interface ContactRow {
  id: string;
  name: string;
  phone: string | null;
  /** Pendientes ya formateados, uno por moneda («2 000 CUP»). */
  receivable: string[];
  payable: string[];
  openDebts: number;
  activePlans: number;
  /**
   * Próxima cuota de sus mensualidades activas, YA resuelta en el servidor
   * («En 3 días» + tono): aquí, en el navegador, «hoy» podría ser otro día.
   */
  due: { label: string; tone: DueTone } | null;
}

/**
 * Lista de contactos con buscador (filtra en el cliente, sin ir al servidor).
 * `toolbar` es el filtro «Todos / Me deben / Les debo», que sí vive en la URL
 * y lo pinta la página.
 */
export function ContactsBrowser({
  contacts,
  toolbar,
}: {
  contacts: ContactRow[];
  toolbar?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const visible = useMemo(
    () => searchContacts(contacts, query),
    [contacts, query]
  );

  return (
    <>
      {/* En móvil, filtro y buscador apilados; con sitio, en una fila. */}
      <div className="flex flex-col gap-3 @2xl/main:flex-row @2xl/main:items-center @2xl/main:justify-between">
        {toolbar}
        <label className="relative block @2xl/main:w-full @2xl/main:max-w-sm">
          <span className="sr-only">Buscar contacto</span>
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o teléfono"
            autoComplete="off"
            className="px-10 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => setQuery("")}
              className="absolute top-1/2 right-1.5 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition-colors hover:bg-subtle hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dense:size-7"
            >
              <X className="size-4" />
            </button>
          )}
        </label>
      </div>

      {visible.length === 0 ? (
        // role=status: quien no ve la lista se entera de que se quedó vacía.
        <div role="status">
          <Card className="py-6 text-center text-sm text-muted">
            Ningún contacto coincide con «{query.trim()}».
          </Card>
        </div>
      ) : (
        // UNA tarjeta con una fila por contacto.
        <Card padding="none" className="divide-y divide-line-2 overflow-hidden">
          {visible.map((contact) => (
            <ContactRowLink key={contact.id} contact={contact} />
          ))}
        </Card>
      )}
    </>
  );
}

function ContactRowLink({ contact }: { contact: ContactRow }) {
  const hasBalance = contact.receivable.length + contact.payable.length > 0;
  // El color del avatar resume el saldo con el mapa de tonos de toda la app:
  // verde = me debe, acento = le debo, gris = nada pendiente (el ámbar queda
  // para los avisos de vencimiento). La dirección va además en TEXTO en los
  // badges («Te debe» / «Le debes»).
  const tone =
    contact.receivable.length > 0
      ? "ok"
      : contact.payable.length > 0
        ? "brand"
        : "neutral";
  const openDebts =
    contact.openDebts > 0
      ? `${contact.openDebts} deuda${
          contact.openDebts === 1 ? " abierta" : "s abiertas"
        }`
      : null;

  return (
    // En móvil, quién arriba y los saldos debajo (alineados con el nombre);
    // con sitio, todo en una fila con los saldos a la derecha.
    <Link
      href={`/contactos/${contact.id}`}
      className="flex flex-col gap-2 px-4 py-3 transition-colors hover:bg-subtle/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset @2xl/main:flex-row @2xl/main:items-center @2xl/main:gap-5"
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <EntityAvatar name={contact.name} tone={tone} />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-heading">
            {contact.name}
          </div>
          {(contact.phone || openDebts) && (
            <div className="flex min-w-0 items-center gap-1 text-xs text-muted">
              {contact.phone && (
                <>
                  <Phone className="size-3 flex-none" />
                  <span className="truncate">{contact.phone}</span>
                </>
              )}
              {openDebts && (
                <span className="flex-none">
                  {contact.phone ? `· ${openDebts}` : openDebts}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-1.5 pl-12 @2xl/main:max-w-[60%] @2xl/main:flex-none @2xl/main:justify-end @2xl/main:pl-0">
        {contact.receivable.map((amount) => (
          <Badge key={`r-${amount}`} variant="ok">
            Te debe {amount}
          </Badge>
        ))}
        {contact.payable.map((amount) => (
          <Badge key={`p-${amount}`} variant="accent">
            Le debes {amount}
          </Badge>
        ))}
        {contact.due && (
          // Mismo badge que la fila de una deuda (texto en UN solo nodo).
          <Badge variant={contact.due.tone} className="whitespace-normal">
            <CalendarClock className="size-3 flex-none" />
            {`Próxima cuota · ${contact.due.label}`}
          </Badge>
        )}
        {contact.activePlans > 0 && (
          <Badge variant="neutral">
            {contact.activePlans} mensualidad
            {contact.activePlans === 1 ? "" : "es"}
          </Badge>
        )}
        {!hasBalance && contact.activePlans === 0 && (
          <span className="text-xs text-muted">Sin deudas abiertas</span>
        )}
      </div>
    </Link>
  );
}
