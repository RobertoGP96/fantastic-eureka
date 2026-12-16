"use client";

import { useState, type ReactNode } from "react";
import { CalendarClock, Search, SearchX } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { InitialsAvatar } from "@/components/icon-tile";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { ListCard, ListRow } from "@/components/ui/list";
import { contactMatchesQuery, type ContactListRow } from "./contact-view";

// Lista de contactos con su buscador. Es cliente solo por la búsqueda: las
// filas llegan ya resueltas del servidor (texto de vencimiento incluido, que
// depende de «hoy» y de la zona de la app).
//
// Misma anatomía que la fila de /deudas para que las dos listas se lean
// igual: en móvil, quién + pendiente arriba y el vencimiento debajo; en
// escritorio, tres columnas con la del pendiente de ancho mínimo fijo (cada
// fila es su propia rejilla y sin él los montos no coincidirían).
const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 @4xl/main:grid-cols-[minmax(0,2fr)_minmax(0,1.6fr)_minmax(9rem,auto)] @4xl/main:items-center @4xl/main:gap-x-5";

// Espacio de no separación (U+00A0), por su código: escrito tal cual en el
// fuente no se distingue de un espacio normal.
const NBSP = String.fromCharCode(0xa0);

/**
 * La línea secundaria parte, si no cabe, ENTRE datos («2 deudas abiertas ·» /
 * «1 mensualidad»), nunca dentro de uno: todos los espacios pasan a ser de no
 * separación salvo el que sigue a cada punto medio.
 */
function keepTogether(text: string): string {
  return text
    .replaceAll(" ", NBSP)
    .replaceAll(`${NBSP}·${NBSP}`, `${NBSP}· `);
}

/** Pendiente de una dirección: una línea por moneda y debajo quién debe. */
function Pending({ amounts, caption }: { amounts: string[]; caption: string }) {
  const [first, ...rest] = amounts;
  if (!first) return null;
  return (
    <div>
      <div className="money text-[15px] font-semibold whitespace-nowrap text-heading">
        {first}
      </div>
      {/* Las monedas no se suman: las demás van debajo, más discretas. */}
      {rest.map((amount) => (
        <div
          key={amount}
          className="money text-xs font-medium whitespace-nowrap text-ink-soft"
        >
          {amount}
        </div>
      ))}
      <div className="text-xs text-muted">{caption}</div>
    </div>
  );
}

export function ContactList({
  rows,
  searchable,
  toolbar,
  empty,
}: {
  rows: ContactListRow[];
  /** Con pocos contactos el buscador solo estorba: lo decide la página. */
  searchable: boolean;
  /** Filtro de la página (va a la izquierda del buscador). */
  toolbar?: ReactNode;
  /** Qué pintar si no llega ninguna fila (el filtro no casa con nadie). */
  empty?: ReactNode;
}) {
  const [query, setQuery] = useState("");
  const showSearch = searchable && rows.length > 0;
  const term = showSearch ? query.trim() : "";
  const visible = term
    ? rows.filter((row) => contactMatchesQuery(row, term))
    : rows;

  return (
    <>
      {(toolbar || showSearch) && (
        <div className="flex flex-col gap-3 @2xl/main:flex-row @2xl/main:items-center @2xl/main:justify-between">
          {toolbar}
          {showSearch && (
            <div className="relative @2xl/main:w-72">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted"
              />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nombre o teléfono"
                aria-label="Buscar contacto"
                maxLength={60}
                autoComplete="off"
                className="pl-10"
              />
            </div>
          )}
        </div>
      )}

      {rows.length === 0 ? (
        empty
      ) : visible.length === 0 ? (
        // role="status": el cambio se anuncia sin mover el foco del buscador.
        <div role="status">
          <EmptyState
            compact
            icon={SearchX}
            title={`Sin resultados para «${term}»`}
            description="Prueba con otro nombre o con el teléfono."
            // anywhere: una búsqueda larga sin espacios no ensancha la tarjeta.
            className="[overflow-wrap:anywhere]"
          />
        </div>
      ) : (
        <ListCard>
          {visible.map((row) => (
            // UN enlace por contacto, con todo su texto dentro.
            <ListRow
              key={row.id}
              href={`/contactos/${row.id}`}
              className={ROW_GRID}
            >
              <div className="col-start-1 row-start-1 flex min-w-0 items-center gap-3">
                <InitialsAvatar name={row.name} tone={row.tone} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-heading">
                    {row.name}
                  </div>
                  {/* Sin truncar: en móvil la línea parte en dos antes que
                      esconder cuántas deudas tiene. break-words: último
                      recurso si un solo dato no cabe en la columna. */}
                  <div className="text-xs break-words text-muted">
                    {keepTogether(
                      row.phone ? `${row.summary} · ${row.phone}` : row.summary
                    )}
                  </div>
                </div>
              </div>

              {row.due && (
                <div className="col-span-2 row-start-2 flex min-w-0 pl-12 @4xl/main:col-span-1 @4xl/main:col-start-2 @4xl/main:row-start-1 @4xl/main:pl-0">
                  {/* whitespace-normal: «… · Vencida hace 12 días» no cabe en
                      una línea en móviles de 320 px. */}
                  <Badge variant={row.due.tone} className="whitespace-normal">
                    <CalendarClock className="size-3 flex-none" />
                    {`Próxima cuota · ${row.due.label}`}
                  </Badge>
                </div>
              )}

              {(row.receivable.length > 0 || row.payable.length > 0) && (
                <div className="col-start-2 row-start-1 flex flex-col items-end gap-1.5 text-right @4xl/main:col-start-3">
                  <Pending amounts={row.receivable} caption="me debe" />
                  <Pending amounts={row.payable} caption="le debo" />
                </div>
              )}
            </ListRow>
          ))}
        </ListCard>
      )}
    </>
  );
}
