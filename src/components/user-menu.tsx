"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LogOut, UserRound } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logoutUser } from "@/app/actions/auth-actions";
import { initials as nameInitials } from "@/lib/initials";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { cn } from "@/lib/utils";

/**
 * Iniciales del USUARIO para su avatar (este menú y el bloque de usuario de
 * la barra lateral, que lo importa de aquí). La regla vive en
 * `@/lib/initials`; aquí solo cambia el relleno: sin nombre, «U» de usuario
 * en vez del «?» de los contactos.
 */
export function initials(name: string): string {
  return nameInitials(name, "U");
}

/**
 * «Cerrar sesión» de los menús de usuario (este y el del bloque de usuario de
 * la barra lateral). Pasa por runAction y solo navega si el cierre salió
 * bien: antes, sin red la promesa se rechazaba sin que nadie la recogiera, y
 * si el servidor fallaba se iba igualmente a /auth/login con la sesión viva.
 */
export function useLogout(): () => Promise<void> {
  const router = useRouter();
  const { showToast } = useUI();

  return async () => {
    const result = await runAction(() => logoutUser());
    if (result.success) {
      router.push("/auth/login");
      router.refresh();
    } else {
      showToast(result.error);
    }
  };
}

/** Avatar con menú de usuario (cabecera de Inicio en móvil). */
export function UserMenu({
  userName,
  userEmail,
  className,
}: {
  userName: string;
  userEmail: string;
  className?: string;
}) {
  const logout = useLogout();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Menú de usuario"
          className={cn(
            "rounded-full ring-1 ring-line transition-transform focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:scale-95",
            className
          )}
        >
          <Avatar size="lg">
            <AvatarFallback>{initials(userName)}</AvatarFallback>
          </Avatar>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="min-w-52">
        <DropdownMenuLabel>
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold text-heading">
              {userName}
            </span>
            <span className="truncate text-xs font-normal text-muted">
              {userEmail}
            </span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/perfil">
            <UserRound />
            Mi perfil
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => void logout()}
        >
          <LogOut />
          Cerrar sesión
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
