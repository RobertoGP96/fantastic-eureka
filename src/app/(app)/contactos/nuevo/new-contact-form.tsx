"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { createContact } from "@/app/actions/contact-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { ContactFields, type ContactValues } from "../contact-fields";

const EMPTY: ContactValues = { name: "", phone: "", note: "" };

export function NewContactForm() {
  const router = useRouter();
  const { showToast } = useUI();
  const [values, setValues] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => createContact(values));
    if (result.success) {
      // `saving` sigue en true mientras navega: evita un contacto duplicado.
      showToast("Contacto creado");
      router.push(`/contactos/${result.data.id}`);
    } else {
      setSaving(false);
      setError(result.error);
    }
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <ContactFields values={values} onChange={setValues} />

      <FormError>{error}</FormError>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={saving || !values.name.trim()}
      >
        {saving ? "Creando…" : "Crear contacto"}
      </Button>
    </form>
  );
}
