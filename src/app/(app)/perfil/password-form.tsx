"use client";

import { useState } from "react";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updatePassword } from "@/app/actions/profile-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";

export function PasswordForm() {
  const { showToast } = useUI();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      updatePassword({ current, next, confirm })
    );
    // La pantalla no navega: tras guardar se vacían los campos y el botón
    // queda deshabilitado por eso.
    setSaving(false);
    if (result.success) {
      showToast("Contraseña actualizada");
      setCurrent("");
      setNext("");
      setConfirm("");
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
          Contraseña actual
        </span>
        <Input
          type="password"
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          autoComplete="current-password"
          required
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-soft">
              Nueva contraseña
            </span>
            <Input
              type="password"
              value={next}
              onChange={(e) => setNext(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-soft">
              Repetir contraseña
            </span>
            <Input
              type="password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
          </label>
        </div>
        <p className="text-xs text-muted">Mínimo 8 caracteres.</p>
      </div>

      <FormError>{error}</FormError>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={saving || !current || !next || !confirm}
      >
        {saving ? "Cambiando…" : "Cambiar contraseña"}
      </Button>
    </form>
  );
}
