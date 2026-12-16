import * as React from "react";
import { cn } from "@/lib/utils";

// Aviso en bloque dentro del contenido (errores de formulario, tasas que
// faltan, confirmaciones). Antes cada formulario copiaba el mismo <p> rojo y
// ninguno llevaba role="alert": el error de una server action no se anunciaba.

type AlertTone = "danger" | "warn" | "ok" | "neutral";

const TONES: Record<AlertTone, string> = {
  danger: "bg-danger-bg text-danger",
  warn: "bg-warn-bg text-warn",
  ok: "bg-ok-bg text-ok",
  neutral: "bg-subtle text-ink-soft",
};

interface AlertProps {
  /** danger y warn se anuncian (role="alert"); ok y neutral son solo visuales. */
  tone?: AlertTone;
  className?: string;
  children: React.ReactNode;
}

function Alert({ tone = "danger", className, children }: AlertProps) {
  const announced = tone === "danger" || tone === "warn";
  return (
    <div
      data-slot="alert"
      role={announced ? "alert" : undefined}
      className={cn(
        "rounded-xl px-3.5 py-2.5 text-sm font-medium",
        TONES[tone],
        className
      )}
    >
      {children}
    </div>
  );
}

interface FormErrorProps {
  children?: React.ReactNode;
  className?: string;
}

/**
 * Error de un formulario: `<FormError>{error}</FormError>` con `error` en
 * null o "" no pinta nada. Al aparecer se monta un role="alert" nuevo, que es
 * lo que hace que el lector de pantalla lo lea.
 */
function FormError({ children, className }: FormErrorProps) {
  if (
    children === null ||
    children === undefined ||
    children === false ||
    children === ""
  ) {
    return null;
  }
  return (
    <Alert tone="danger" className={className}>
      {children}
    </Alert>
  );
}

export { Alert, FormError, type AlertTone };
