// Doble de `@/components/form-drawer` para probar lo que vive DENTRO de un
// drawer sin montar vaul (necesita `matchMedia`, que jsdom no trae):
//
//   vi.mock("@/components/form-drawer", () => import("@/test/form-drawer-double"));
//
// Mantiene lo que importa a un `ConfirmDrawer` real: el contenido solo existe
// con el drawer abierto, `setBusy` es estado de verdad y se olvida al cerrar.

import { createContext, useContext, useState, type ReactNode } from "react";

interface DrawerContext {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  close: () => void;
}

const Context = createContext<DrawerContext | null>(null);

function OpenDrawer({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Context.Provider value={{ busy, setBusy, close: onClose }}>
      <div role="dialog" aria-label={title}>
        {children}
      </div>
    </Context.Provider>
  );
}

export function FormDrawer({
  open,
  ...props
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return open ? <OpenDrawer {...props} /> : null;
}

export function useFormDrawer(): DrawerContext {
  const context = useContext(Context);
  if (!context) throw new Error("useFormDrawer fuera del doble de FormDrawer");
  return context;
}

export const FormDrawerBody = ({ children }: { children: ReactNode }) => (
  <div>{children}</div>
);
export const FormDrawerFooter = FormDrawerBody;
