"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormError } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { loginUser } from "@/app/actions/auth-actions";
import { runAction } from "@/lib/run-action";

export function LoginForm({
  registrationOpen = true,
}: {
  /** Con el registro cerrado no se ofrece un enlace que no lleva a nada. */
  registrationOpen?: boolean;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() => loginUser({ email, password }));
    if (result.success) {
      // `saving` sigue en true mientras navega a Inicio.
      router.push("/");
      router.refresh();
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
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Correo
        </span>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="tu@correo.com"
          autoComplete="email"
          required
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-ink-soft">
          Contraseña
        </span>
        <Input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="••••••••"
          autoComplete="current-password"
          required
        />
      </label>

      <FormError>{error}</FormError>

      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={saving || !email.trim() || !password}
      >
        {saving ? "Entrando…" : "Entrar"}
      </Button>

      {registrationOpen && (
        <p className="text-center text-sm text-muted">
          ¿No tienes cuenta?{" "}
          <Link
            href="/auth/registro"
            className="font-semibold text-brand-ink transition-colors hover:text-brand-mid"
          >
            Regístrate
          </Link>
        </p>
      )}
    </form>
  );
}
