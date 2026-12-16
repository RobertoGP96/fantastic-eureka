"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { normalizeContactName } from "@/lib/contacts-core";

// Campo «Contacto» de los formularios de deuda y de mensualidad. Antes cada
// uno traía su selector y solo el de deudas dejaba crear a la persona al
// vuelo: quien no tenía deudas no podía ponerle nombre a una renta.
//
// Radix Select no admite valor vacío, así que «nuevo» y «ninguno» viajan como
// centinelas; `contactPayload` los traduce a lo que esperan las actions.

/** Centinela de «+ Nuevo contacto»: se manda el nombre, no un id. */
export const NEW_CONTACT = "__new__";
/** Centinela de «Sin contacto» (solo con `allowNone`). */
export const NO_CONTACT = "__none__";

export interface ContactOption {
  id: string;
  name: string;
}

/**
 * Lo que mandan createDebt / createPlan según lo elegido: un contacto
 * existente (`contactId`), uno nuevo por su nombre (`contactName`) o nada.
 */
export function contactPayload(
  selection: string,
  newName: string
): { contactId?: string; contactName?: string } {
  if (selection === NEW_CONTACT) return { contactName: newName.trim() };
  if (selection === NO_CONTACT) return {};
  return { contactId: selection };
}

/** false mientras «+ Nuevo contacto» siga sin nombre (bloquea el envío). */
export function isContactReady(selection: string, newName: string): boolean {
  return selection !== NEW_CONTACT || newName.trim().length > 0;
}

export function ContactField({
  contacts,
  value,
  onValueChange,
  newName,
  onNewNameChange,
  allowNone = false,
  label = "Contacto",
}: {
  contacts: readonly ContactOption[];
  /** Id de un contacto, NEW_CONTACT o NO_CONTACT. */
  value: string;
  onValueChange: (value: string) => void;
  /** Nombre tecleado para el contacto nuevo. */
  newName: string;
  onNewNameChange: (name: string) => void;
  /** Ofrece «Sin contacto» (mensualidades: el contacto es opcional). */
  allowNone?: boolean;
  /** Rótulo visible. Es SOLO texto: los tests abren el selector por él. */
  label?: string;
}) {
  const hintId = useId();
  const isNew = value === NEW_CONTACT;

  // El servicio no duplica: si el nombre tecleado ya es el de un contacto
  // (salvo mayúsculas, acentos o espacios) reutiliza ese. Se avisa aquí para
  // que no sorprenda ver la deuda bajo un nombre escrito de otra forma.
  const typed = isNew ? normalizeContactName(newName) : "";
  const existing = typed
    ? contacts.find((contact) => normalizeContactName(contact.name) === typed)
    : undefined;

  return (
    // El nombre del contacto nuevo va pegado a su selector (hueco menor que
    // entre campos): es la segunda mitad de la misma pregunta.
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">{label}</span>
        <Select value={value} onValueChange={onValueChange}>
          <SelectTrigger variant="form" className="w-full">
            {/* truncate: un nombre de 60 caracteres no cabe en un móvil. */}
            <span className="min-w-0 truncate">
              <SelectValue />
            </span>
          </SelectTrigger>
          <SelectContent>
            {allowNone && <SelectItem value={NO_CONTACT}>Sin contacto</SelectItem>}
            <SelectItem value={NEW_CONTACT}>+ Nuevo contacto</SelectItem>
            {contacts.map((contact) => (
              <SelectItem key={contact.id} value={contact.id}>
                {contact.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </label>

      {isNew && (
        // Fuera del <label> del selector y sin rótulo visible: los tests E2E
        // lo localizan por su placeholder, que debe ser único en la página.
        <Input
          value={newName}
          onChange={(e) => onNewNameChange(e.target.value)}
          placeholder="Nombre del contacto"
          aria-label="Nombre del contacto"
          aria-describedby={existing ? hintId : undefined}
          maxLength={60}
          autoComplete="off"
          required
        />
      )}

      {existing && (
        <p id={hintId} className="text-xs text-muted">
          Ya tienes a «{existing.name}» entre tus contactos: se usará ese en
          lugar de crear otro.
        </p>
      )}
    </div>
  );
}
