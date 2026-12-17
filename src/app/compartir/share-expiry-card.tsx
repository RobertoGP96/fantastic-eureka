"use client";

import { useEffect, useState } from "react";
import { StatCard } from "@/components/stat-card";
import { shareExpiryText } from "./expiry";

/**
 * Tarjeta «Vence en …» de la vista pública. Es cliente porque quien abre el
 * enlace puede estar en otra zona horaria que la instancia: el tiempo
 * restante se actualiza solo y la hora de corte se pinta en SU reloj.
 */
export function ShareExpiryCard({
  expiresAt,
  renderedAt,
  className,
}: {
  /** ISO (serializable servidor → cliente). */
  expiresAt: string;
  /** Instante en que el servidor pintó la página, en ISO. */
  renderedAt: string;
  className?: string;
}) {
  // Primer render (servidor e hidratación) con el reloj del SERVIDOR: el
  // tiempo restante sale igual en los dos lados. La hora de corte depende de
  // la zona horaria, así que espera a montar; mientras, un espacio le guarda
  // el renglón para que la tarjeta no crezca al aparecer.
  const [now, setNow] = useState(() => new Date(renderedAt));
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setNow(new Date());
    setMounted(true);
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(timer);
  }, []);

  const text = shareExpiryText(new Date(expiresAt), now);

  return (
    <StatCard
      label={text.label}
      value={text.value}
      hint={mounted ? text.hint : " "}
      tone={text.expired ? "danger" : "default"}
      className={className}
    />
  );
}
