"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateProfile } from "@/app/actions/profile-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export function ProfileForm({
  initialName,
  initialEmail,
}: {
  initialName: string;
  initialEmail: string;
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [name, setName] = useState(initialName);
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const dirty = name !== initialName || email !== initialEmail;

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => updateProfile({ name, email }));
    // La pantalla no navega: tras guardar, `dirty` vuelve a false con el
    // refresco y el botón queda deshabilitado por eso.
    setSaving(false);
    if (result.success) {
      showToast("Perfil actualizado");
      router.refresh();
    } else {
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
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Nombre
        </span>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={60}
          autoComplete="name"
          required
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Correo
        </span>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          required
        />
      </label>

      <FormError>{error}</FormError>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={saving || !dirty || !name.trim() || !email.trim()}
      >
        {saving ? "Guardando…" : "Guardar cambios"}
      </Button>
    </form>
  );
}
