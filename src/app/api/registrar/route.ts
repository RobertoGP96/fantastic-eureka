import { getSessionUser } from "@/lib/auth";
import { loadRegisterOptions } from "@/lib/form-options";
import type { RegisterOptions } from "@/lib/form-option-types";
import type { ActionResult } from "@/lib/schemas";
import { SESSION_EXPIRED } from "@/lib/services/context";

export const dynamic = "force-dynamic";

// Opciones del formulario de alta de movimientos, que el panel pide al
// abrirse (src/components/register-trigger.tsx). Es un GET y no una server
// action a propósito: abrir el panel apila una entrada en el historial, y eso
// con una action en vuelo hace que Next la descarte y repita la página.
export async function GET() {
  const reply = (result: ActionResult<RegisterOptions>, status = 200) =>
    Response.json(result, {
      status,
      headers: { "Cache-Control": "no-store" },
    });

  try {
    const user = await getSessionUser();
    if (!user) return reply({ success: false, error: SESSION_EXPIRED }, 401);
    return reply({ success: true, data: await loadRegisterOptions(user.id) });
  } catch (error) {
    console.error("Opciones de registro:", error);
    return reply(
      { success: false, error: "No se pudo cargar el formulario." },
      500
    );
  }
}
