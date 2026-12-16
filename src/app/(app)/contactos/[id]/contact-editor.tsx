"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Pencil, Phone } from "lucide-react";
import { SectionHeader } from "@/components/section-header";
import { FormError } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { updateContact } from "@/app/actions/contact-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { ContactFields, type ContactValues } from "../contact-fields";
import { telHref, whatsappHref } from "../contact-view";

interface EditableContact {
  id: string;
  name: string;
  phone: string | null;
  note: string | null;
}

const toValues = (contact: EditableContact): ContactValues => ({
  name: contact.name,
  phone: contact.phone ?? "",
  note: contact.note ?? "",
});

// Mismo alto de cabecera con y sin el botón «Editar»: al abrir o cerrar la
// edición el contenido de la tarjeta no da un salto.
const HEADER = "min-h-8 items-center";

/**
 * Contenido de la tarjeta «Datos del contacto»: teléfono y nota con sus
 * accesos rápidos y, tras «Editar», el formulario en el mismo sitio. El marco
 * y el <section> los pone la página; el encabezado va aquí porque su acción
 * («Editar») depende del estado de este componente.
 */
export function ContactEditor({ contact }: { contact: EditableContact }) {
  const router = useRouter();
  const { showToast } = useUI();
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState(() => toValues(contact));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // «Guardar» y «Cancelar» desmontan el formulario que tenía el foco: al
  // volver a la vista de lectura lo recoge «Editar» en vez de perderse en
  // <body> (mismo patrón que SettleInstallment).
  const refocusEdit = useRef(false);
  const takeFocus = (node: HTMLElement | null) => {
    if (node && refocusEdit.current) {
      refocusEdit.current = false;
      node.focus();
    }
  };

  const startEditing = () => {
    // Parte siempre de lo guardado: una edición cancelada no deja restos.
    setValues(toValues(contact));
    setError(null);
    setEditing(true);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    // updateContact REEMPLAZA los tres datos (teléfono o nota vacíos quedan
    // sin dato): se mandan siempre los tres, aunque solo cambie uno.
    const result = await runAction(() =>
      updateContact({ id: contact.id, ...values })
    );
    // Se queda en la página: aquí sí vuelve a false también tras el éxito.
    setSaving(false);
    if (result.success) {
      showToast("Contacto actualizado");
      refocusEdit.current = true;
      setEditing(false);
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  if (editing) {
    return (
      <>
        <SectionHeader
          size="sm"
          title="Datos del contacto"
          className={HEADER}
        />
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <ContactFields values={values} onChange={setValues} autoFocusName />
          <FormError>{error}</FormError>
          <div className="flex justify-end gap-2">
            <Button
              type="submit"
              size="sm"
              disabled={saving || !values.name.trim()}
            >
              {saving ? "Guardando…" : "Guardar"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={saving}
              onClick={() => {
                refocusEdit.current = true;
                setEditing(false);
              }}
            >
              Cancelar
            </Button>
          </div>
        </form>
      </>
    );
  }

  const tel = contact.phone ? telHref(contact.phone) : null;
  const whatsapp = contact.phone ? whatsappHref(contact.phone) : null;

  return (
    <>
      <SectionHeader
        size="sm"
        title="Datos del contacto"
        className={HEADER}
        action={
          <Button
            ref={takeFocus}
            variant="ghost"
            size="sm"
            className="-my-1 -mr-2 flex-none"
            onClick={startEditing}
          >
            <Pencil className="size-3.5" />
            Editar
          </Button>
        }
      />

      {contact.phone || contact.note ? (
        <dl className="flex flex-col gap-3">
          {contact.phone && (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="flex-none text-sm text-muted">Teléfono</dt>
              <dd className="min-w-0 text-right text-sm font-medium break-words text-heading">
                {contact.phone}
              </dd>
            </div>
          )}
          {contact.note && (
            // La nota va debajo de su rótulo: hasta 200 caracteres alineados
            // a la derecha en una columna estrecha no se leen.
            <div className="flex flex-col gap-1">
              <dt className="text-sm text-muted">Nota</dt>
              <dd className="text-sm break-words text-ink">{contact.note}</dd>
            </div>
          )}
        </dl>
      ) : (
        <p className="text-sm text-muted">
          Sin teléfono ni nota. Añádelos con «Editar».
        </p>
      )}

      {(tel || whatsapp) && (
        <div className="mt-4 flex flex-wrap gap-2">
          {tel && (
            <a
              href={tel}
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <Phone className="size-3.5" />
              Llamar
            </a>
          )}
          {whatsapp && (
            <a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline", size: "sm" })}
            >
              <MessageCircle className="size-3.5" />
              WhatsApp
            </a>
          )}
        </div>
      )}
    </>
  );
}
