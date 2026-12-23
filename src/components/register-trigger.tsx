"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { FormDrawerBody } from "@/components/form-drawer";
import { FormError } from "@/components/form-field";
import { FormPopover } from "@/components/form-popover";
import { NoAccountsYet, RegisterForm } from "@/components/register-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { usePanel } from "@/hooks/use-panel";
import type { RegisterOptions } from "@/lib/form-option-types";
import {
  registerHref,
  resolveRegisterMode,
  type RegisterMode,
} from "@/lib/register-core";
import type { ActionResult } from "@/lib/schemas";

/**
 * Acceso a «registrar un movimiento»: abre el formulario sin salir de la
 * página, en un popover junto al botón (escritorio) o en una hoja inferior
 * (móvil). Sigue siendo un enlace a /registrar: abrirlo en otra pestaña, o
 * pulsarlo estando ya en esa página, va a la página completa. Sin estilos
 * propios: la clase la pone quien lo usa.
 */
export function RegisterTrigger({
  mode,
  accountId,
  className,
  children,
  "aria-label": ariaLabel,
}: {
  mode?: RegisterMode;
  accountId?: string;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}) {
  const pathname = usePathname();
  // Un panel por acceso (el popover se ancla al botón pulsado). usePanel se
  // encarga de olvidarlo al cambiar de página.
  const { isOpen, open, close, closeAndGo } = usePanel(`registrar${useId()}`);

  return (
    <FormPopover
      open={isOpen}
      onClose={close}
      onCloseAndGo={closeAndGo}
      title="Registrar movimiento"
      trigger={
        <Link
          href={registerHref({ mode, accountId })}
          aria-label={ariaLabel}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          className={className}
          onClick={(event) => {
            const newTab =
              event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
            if (newTab || pathname === "/registrar") return;
            event.preventDefault();
            open();
          }}
        >
          {children}
        </Link>
      }
    >
      <RegisterPanel mode={mode} accountId={accountId} />
    </FormPopover>
  );
}

const LOAD_ERROR =
  "No se pudo cargar el formulario. Revisa tu conexión e inténtalo de nuevo.";

async function fetchOptions(
  signal: AbortSignal
): Promise<ActionResult<RegisterOptions>> {
  try {
    const response = await fetch("/api/registrar", { signal });
    return (await response.json()) as ActionResult<RegisterOptions>;
  } catch {
    // Sin red, o el login en HTML si la cookie ya no está.
    return { success: false, error: LOAD_ERROR };
  }
}

/** Pide las opciones en cada apertura: saldos de caja y tasas al día. */
function RegisterPanel({
  mode,
  accountId,
}: {
  mode?: RegisterMode;
  accountId?: string;
}) {
  const [result, setResult] = useState<ActionResult<RegisterOptions> | null>(
    null
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void fetchOptions(controller.signal).then((next) => {
      if (!controller.signal.aborted) setResult(next);
    });
    return () => controller.abort();
  }, [attempt]);

  if (!result) return <PanelSkeleton />;

  if (!result.success) {
    return (
      <FormDrawerBody>
        <FormError>{result.error}</FormError>
        <Button
          variant="outline"
          onClick={() => {
            setResult(null);
            setAttempt((n) => n + 1);
          }}
        >
          Reintentar
        </Button>
      </FormDrawerBody>
    );
  }

  const options = result.data;
  if (options.accounts.length === 0) {
    return (
      <FormDrawerBody>
        <NoAccountsYet />
      </FormDrawerBody>
    );
  }
  return (
    <RegisterForm
      {...options}
      initialMode={resolveRegisterMode(mode, options.accounts.length)}
      initialAccountId={
        options.accounts.some((account) => account.id === accountId)
          ? accountId
          : undefined
      }
    />
  );
}

// Mismo alto aproximado que el formulario, para que no dé un salto al llegar.
function PanelSkeleton() {
  return (
    <FormDrawerBody>
      <span role="status" className="sr-only">
        Cargando formulario…
      </span>
      <Skeleton className="h-11 w-full dense:h-9" />
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-11 w-full dense:h-9" />
        </div>
      ))}
      <Skeleton className="mt-2 h-11 w-full" />
    </FormDrawerBody>
  );
}
