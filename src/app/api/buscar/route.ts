import { getSessionUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import type { ActionResult } from "@/lib/schemas";
import type { SearchGroup } from "@/lib/search-core";
import { SESSION_EXPIRED } from "@/lib/services/context";
import { searchAll } from "@/lib/services/search-service";

export const dynamic = "force-dynamic";

// Resultados del buscador general (src/components/global-search.tsx).
//   · Ruta y no server action: se cancela al seguir tecleando, y las actions
//     van en fila (una búsqueda lenta retendría a la siguiente y a la
//     navegación).
//   · POST aunque solo lea: lo buscado (nombres, teléfonos, montos) no debe
//     quedar en la URL ni, por tanto, en los registros del servidor.
export async function POST(request: Request) {
  const reply = (result: ActionResult<SearchGroup[]>, status = 200) =>
    Response.json(result, {
      status,
      headers: { "Cache-Control": "no-store" },
    });

  try {
    const user = await getSessionUser();
    if (!user) return reply({ success: false, error: SESSION_EXPIRED }, 401);

    const body = (await request.json().catch(() => null)) as {
      q?: unknown;
    } | null;
    const result = await searchAll({ db: prisma, userId: user.id }, body?.q);
    return reply(result);
  } catch (error) {
    console.error("Buscador:", error);
    return reply(
      { success: false, error: "No se pudo buscar. Inténtalo de nuevo." },
      500
    );
  }
}
