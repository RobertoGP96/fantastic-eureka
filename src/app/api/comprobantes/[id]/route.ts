import { prisma } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { fileStorage } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Archivo de un comprobante. Es la ÚNICA vía para verlo: exige sesión y que
// el comprobante sea del usuario; el almacén no tiene acceso público.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const fail = (message: string, status: number) =>
    new Response(message, { status, headers: { "Cache-Control": "no-store" } });

  try {
    const user = await getSessionUser();
    if (!user) return fail("No autorizado", 401);
    const { id } = await params;
    const receipt = await prisma.receipt.findFirst({
      where: { id, userId: user.id },
      select: { fileKey: true, fileName: true, fileType: true },
    });
    const body =
      receipt?.fileKey && (await fileStorage()?.get(receipt.fileKey));
    if (!receipt || !body) return fail("Archivo no encontrado", 404);

    return new Response(body, {
      headers: {
        "Content-Type": receipt.fileType ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(receipt.fileName ?? "comprobante")}`,
        // El archivo de un comprobante no cambia nunca: guardarlo un día en el
        // navegador ahorra tráfico del almacén. `Vary` lo ata a la sesión.
        "Cache-Control": "private, max-age=86400",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    console.error("Archivo de comprobante:", error);
    return fail("No se pudo cargar el archivo", 502);
  }
}
