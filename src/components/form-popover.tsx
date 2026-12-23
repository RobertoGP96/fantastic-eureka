"use client";

import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import {
  FormDrawer,
  FormDrawerContext,
  type FormDrawerContextValue,
} from "@/components/form-drawer";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { useDismissOnBack } from "@/hooks/use-dismiss-on-back";
import {
  POPOVER_GAP,
  POPOVER_MARGIN,
  popoverSide,
  type PopoverSide,
} from "@/lib/popover-side";

// Formulario que se abre JUNTO al botón que lo lanza: popover anclado en
// escritorio (md+) y hoja inferior (`FormDrawer`) en móvil. El contenido es
// el mismo en los dos: un <form> con `FormDrawerBody` + `FormDrawerFooter`
// que habla con su contenedor por `useFormDrawer()`.
//
// Como en los drawers, el contenido solo se monta abierto (cada apertura
// estrena formulario) y el botón Atrás lo cierra.

interface FormPopoverProps {
  open: boolean;
  /** Petición de cierre (clic fuera, Escape, botón ✕, Atrás). */
  onClose: () => void;
  /** Cierra navegando a `href`. */
  onCloseAndGo: (href: string) => void;
  title: string;
  /** Botón o enlace al que se ancla; debe aceptar `ref`. */
  trigger: ReactElement;
  children: ReactNode;
}

type View = { kind: "drawer" } | { kind: "popover"; side: PopoverSide };

export function FormPopover({
  open,
  onClose,
  onCloseAndGo,
  title,
  trigger,
  children,
}: FormPopoverProps) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [busy, setBusy] = useState(false);
  // Forma y lado se deciden AL ABRIR (antes de pintar) y no cambian mientras
  // está abierto: girar una tablet no debe tirar un formulario a medias.
  const [view, setView] = useState<View | null>(null);
  const [shown, setShown] = useState(false);

  useLayoutEffect(() => {
    if (open) {
      const rect = anchorRef.current?.getBoundingClientRect();
      setView(
        rect && window.matchMedia("(min-width: 768px)").matches
          ? {
              kind: "popover",
              side: popoverSide(rect, {
                width: window.innerWidth,
                height: window.innerHeight,
              }),
            }
          : { kind: "drawer" }
      );
    } else {
      setBusy(false);
    }
    setShown(open);
  }, [open]);

  const visible = open && shown;
  const popoverOpen = visible && view?.kind === "popover";

  const dismiss = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  // En móvil lo hace el propio FormDrawer.
  useDismissOnBack(popoverOpen, dismiss);

  const context = useMemo<FormDrawerContextValue>(
    () => ({
      inDrawer: true,
      busy,
      setBusy,
      close: onClose,
      closeAndGo: onCloseAndGo,
    }),
    [busy, onClose, onCloseAndGo]
  );

  return (
    <>
      <Popover
        // Modal: bloquea el scroll de la página, que se llevaría el ancla.
        modal
        open={popoverOpen}
        onOpenChange={(next) => {
          if (!next) dismiss();
        }}
      >
        <PopoverAnchor asChild ref={anchorRef}>
          {trigger}
        </PopoverAnchor>
        <PopoverContent
          ref={contentRef}
          side={view?.kind === "popover" ? view.side : "bottom"}
          align="start"
          sideOffset={POPOVER_GAP}
          collisionPadding={POPOVER_MARGIN}
          aria-labelledby={titleId}
          className="flex w-[400px] flex-col overflow-hidden"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            contentRef.current?.focus();
          }}
          // Sin PopoverTrigger, Radix no sabe adónde devolver el foco.
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            anchorRef.current?.focus();
          }}
        >
          <div className="flex shrink-0 items-center gap-3 px-5 pt-4 pb-3">
            <h2
              id={titleId}
              className="min-w-0 flex-1 text-base font-semibold text-heading"
            >
              {title}
            </h2>
            <button
              type="button"
              aria-label="Cerrar"
              disabled={busy}
              onClick={dismiss}
              className="-mr-1.5 flex size-9 flex-none items-center justify-center rounded-xl text-ink-soft transition-colors hover:bg-subtle hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-50"
            >
              <X className="size-[18px]" />
            </button>
          </div>
          <FormDrawerContext.Provider value={context}>
            {children}
          </FormDrawerContext.Provider>
        </PopoverContent>
      </Popover>
      {/* Se monta con la primera apertura en móvil: los accesos cerrados no
          cargan con un drawer cada uno. */}
      {view?.kind === "drawer" && (
        <FormDrawer
          open={visible}
          onClose={onClose}
          onCloseAndGo={onCloseAndGo}
          title={title}
          side="bottom"
        >
          {children}
        </FormDrawer>
      )}
    </>
  );
}
