"use client";

import { Input } from "@/components/ui/input";

// Los tres campos de un contacto, compartidos por el alta (/contactos/nuevo)
// y la edición en su detalle: mismos rótulos, límites y ayudas en los dos.
// Los límites son los de contactSchema (60 / 30 / 200).

export interface ContactValues {
  name: string;
  phone: string;
  note: string;
}

export function ContactFields({
  values,
  onChange,
  autoFocusName = false,
}: {
  values: ContactValues;
  onChange: (values: ContactValues) => void;
  /** Al abrir la edición el cursor va al nombre (lo que más se corrige). */
  autoFocusName?: boolean;
}) {
  const set = (patch: Partial<ContactValues>) =>
    onChange({ ...values, ...patch });

  return (
    <>
      {/* autoComplete off: es el nombre de OTRA persona; el navegador
          proponía los datos del propio usuario. */}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">Nombre</span>
        <Input
          value={values.name}
          onChange={(e) => set({ name: e.target.value })}
          placeholder="Nombre y apellidos"
          maxLength={60}
          autoComplete="off"
          autoFocus={autoFocusName}
          required
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Teléfono (opcional)
        </span>
        <Input
          type="tel"
          inputMode="tel"
          value={values.phone}
          onChange={(e) => set({ phone: e.target.value })}
          placeholder="+53 5 123 4567"
          maxLength={30}
          autoComplete="off"
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Nota (opcional)
        </span>
        <Input
          value={values.note}
          onChange={(e) => set({ note: e.target.value })}
          placeholder="Vecino, proveedor, acuerdos…"
          maxLength={200}
          autoComplete="off"
        />
      </label>
    </>
  );
}
