"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Coins,
  LoaderCircle,
  Search,
  Tags,
  X,
  type LucideIcon,
} from "lucide-react";
import { EntityAvatar } from "@/components/entity-avatar";
import { receiptIcon } from "@/components/receipt-row";
import { TX_TONE_CLASS, txKindIcon, txTone } from "@/components/tx-list";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from "@/components/ui/popover";
import { getAccountIcon } from "@/lib/account-icons";
import {
  debtIcon,
  debtTone,
  planIcon,
  planTone,
  TILE_TONE,
} from "@/lib/commitment-tones";
import { invoiceTone } from "@/lib/invoices-core";
import type { ActionResult } from "@/lib/schemas";
import {
  matchPages,
  SEARCH_MAX_LENGTH,
  SEARCH_MIN_LENGTH,
  type SearchGroup,
  type SearchHit,
  type SearchVisual,
} from "@/lib/search-core";
import { cn } from "@/lib/utils";

const DEBOUNCE_MS = 200;
const SEARCH_ERROR =
  "No se pudo buscar. Revisa tu conexión e inténtalo de nuevo.";

interface Settled {
  /** Texto al que responde: si ya no es el del campo, está anticuado. */
  term: string;
  groups: SearchGroup[];
  error: string | null;
}

async function fetchResults(
  term: string,
  signal: AbortSignal
): Promise<ActionResult<SearchGroup[]>> {
  try {
    const response = await fetch("/api/buscar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ q: term }),
      signal,
    });
    return (await response.json()) as ActionResult<SearchGroup[]>;
  } catch {
    // Sin red, o el login en HTML si la cookie ya no está.
    return { success: false, error: SEARCH_ERROR };
  }
}

/**
 * Buscador general: campo con los resultados en un popover debajo. Vive en la
 * barra superior (escritorio) y bajo la cabecera de Inicio (móvil).
 *
 * El foco NO sale del campo mientras se busca (patrón combobox): las flechas
 * mueven la opción activa y Enter la abre. Cada resultado es además un enlace
 * de verdad, así que Ctrl+clic lo abre en otra pestaña.
 */
export function GlobalSearch({
  shortcut = false,
  className,
}: {
  /** Ctrl/Cmd+K lleva el foco aquí (solo la instancia de escritorio). */
  shortcut?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const listId = useId();
  const anchorRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [settled, setSettled] = useState<Settled | null>(null);
  const [activeHref, setActiveHref] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const term = query.trim();
  const visible = open && term.length >= SEARCH_MIN_LENGTH;
  const loading = visible && settled?.term !== term;

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const result = await fetchResults(term, controller.signal);
      if (controller.signal.aborted) return;
      setSettled(
        result.success
          ? { term, groups: result.data, error: null }
          : { term, groups: [], error: result.error }
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [visible, term, attempt]);

  useEffect(() => {
    if (!shortcut) return;
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || event.altKey || event.shiftKey)
        return;
      if (!event.ctrlKey && !event.metaKey) return;
      // Oculto (móvil) o con un panel abierto encima, que retiene el foco.
      if (!inputRef.current?.getClientRects().length) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      event.preventDefault();
      inputRef.current.focus();
      inputRef.current.select();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcut]);

  const pages = useMemo(() => matchPages(term), [term]);
  // Mientras llega la respuesta siguen a la vista los resultados anteriores:
  // vaciar la lista en cada tecla la haría parpadear.
  const groups = useMemo(() => settled?.groups ?? [], [settled]);
  const hrefs = useMemo(
    () => [
      ...pages.map((page) => page.href),
      ...groups.flatMap((group) => group.hits.map((hit) => hit.href)),
    ],
    [pages, groups]
  );
  const active =
    activeHref !== null && hrefs.includes(activeHref)
      ? activeHref
      : (hrefs[0] ?? null);
  const optionId = (href: string) => `${listId}-${hrefs.indexOf(href)}`;

  const reset = useCallback(() => {
    setOpen(false);
    setQuery("");
    setSettled(null);
    setActiveHref(null);
    inputRef.current?.blur();
  }, []);

  const move = (step: number) => {
    if (hrefs.length === 0) return;
    const from = active === null ? -1 : hrefs.indexOf(active);
    const next = hrefs[(from + step + hrefs.length) % hrefs.length];
    setActiveHref(next);
    document
      .getElementById(optionId(next))
      ?.scrollIntoView?.({ block: "nearest" });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // Componiendo un acento o un carácter: esas teclas no son para la lista.
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      if (visible) setOpen(false);
      else reset();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (visible) move(event.key === "ArrowDown" ? 1 : -1);
      else setOpen(true);
      return;
    }
    if (event.key === "Enter" && visible && active !== null) {
      event.preventDefault();
      // Con la lista aún anticuada abriría un resultado de OTRA búsqueda; las
      // páginas no esperan al servidor y siempre están al día.
      if (loading && !pages.some((page) => page.href === active)) return;
      router.push(active);
      reset();
    }
  };

  const optionProps = (href: string) => ({
    id: optionId(href),
    href,
    role: "option" as const,
    "aria-selected": href === active,
    tabIndex: -1,
    // La lista cambia con cada tecla: no se precarga nada.
    prefetch: false,
    className: cn(
      "flex min-h-11 items-center gap-2.5 rounded-lg px-2 py-1.5 dense:min-h-9",
      href === active && "bg-subtle"
    ),
    onMouseMove: () => setActiveHref(href),
    onClick: (event: MouseEvent) => {
      const newTab =
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
      if (!newTab) reset();
    },
  });

  const error = loading ? null : settled?.error;
  const nothing = !loading && !error && hrefs.length === 0;

  return (
    <Popover open={visible} onOpenChange={setOpen}>
      <PopoverAnchor asChild>
        <div ref={anchorRef} className={cn("relative", className)}>
          {loading ? (
            <LoaderCircle className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 animate-spin text-muted dense:left-2.5 dense:size-3.5" />
          ) : (
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted dense:left-2.5 dense:size-3.5" />
          )}
          <Input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-label="Buscar en la app"
            aria-autocomplete="list"
            aria-expanded={visible}
            aria-controls={visible ? listId : undefined}
            aria-activedescendant={
              visible && active !== null ? optionId(active) : undefined
            }
            aria-keyshortcuts={shortcut ? "Control+K Meta+K" : undefined}
            placeholder="Buscar…"
            enterKeyHint="go"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={SEARCH_MAX_LENGTH}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveHref(null);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onKeyDown={onKeyDown}
            // Más discreto que un campo de formulario: relleno neutro sin borde y
            // 32 px con ratón. En táctil conserva los 16 px de texto (iOS).
            className={cn(
              "h-10 rounded-lg border-transparent bg-subtle pr-10 pl-9 hover:bg-line focus-visible:bg-card focus-visible:ring-1 focus-visible:ring-offset-0 dense:h-8 dense:pr-8 dense:pl-8",
              shortcut && "dense:pr-14"
            )}
          />
          {query ? (
            <button
              type="button"
              aria-label="Borrar búsqueda"
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="absolute top-1/2 right-1 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted transition-colors hover:text-heading focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dense:size-6"
            >
              <X className="size-4 dense:size-3.5" />
            </button>
          ) : (
            shortcut && (
              <kbd
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 right-2.5 hidden -translate-y-1/2 font-sans text-[11px] text-muted dense:block"
              >
                Ctrl K
              </kbd>
            )
          )}
        </div>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        sideOffset={6}
        collisionPadding={12}
        aria-label="Resultados de la búsqueda"
        className="flex w-(--radix-popover-trigger-width) flex-col overflow-hidden md:w-88"
        // El foco se queda en el campo, al abrir y al cerrar.
        onOpenAutoFocus={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => event.preventDefault()}
        // Escape lo atiende el campo: cierra primero y borra después.
        onEscapeKeyDown={(event) => event.preventDefault()}
        // El propio campo está «fuera» del popover, pero no lo cierra.
        onInteractOutside={(event) => {
          if (anchorRef.current?.contains(event.target as Node)) {
            event.preventDefault();
          }
        }}
        // Pulsar un resultado no le quita el foco (ni el teclado) al campo.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div className="max-h-[26rem] min-h-0 overflow-y-auto overscroll-contain p-1.5">
          <div
            id={listId}
            role="listbox"
            aria-label="Resultados"
            aria-busy={loading}
          >
            {pages.length > 0 && (
              <ResultGroup id={`${listId}-pages`} label="Ir a">
                {pages.map((page) => (
                  <Link key={page.href} {...optionProps(page.href)}>
                    <Tile icon={ChevronRight} />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-heading">
                      {page.label}
                    </span>
                  </Link>
                ))}
              </ResultGroup>
            )}
            {groups.map((group) => (
              <ResultGroup
                key={group.key}
                id={`${listId}-${group.key}`}
                label={group.label}
                hint={
                  group.hasMore
                    ? group.key === "transactions"
                      ? `Los ${group.hits.length} más recientes`
                      : `Los ${group.hits.length} primeros`
                    : undefined
                }
              >
                {group.hits.map((hit) => (
                  <Link key={hit.href} {...optionProps(hit.href)}>
                    <HitContent hit={hit} />
                  </Link>
                ))}
              </ResultGroup>
            ))}
          </div>
          {loading && hrefs.length === 0 && (
            <p role="status" className="px-3 py-5 text-center text-sm text-muted">
              Buscando…
            </p>
          )}
          {nothing && (
            <p
              role="status"
              className="px-3 py-5 text-center text-sm break-words text-muted"
            >
              Nada coincide con «{term}».
            </p>
          )}
          {error && (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 px-3 py-4 text-center text-sm text-danger"
            >
              {error}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSettled(null);
                  setAttempt((n) => n + 1);
                }}
              >
                Reintentar
              </Button>
            </div>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function ResultGroup({
  id,
  label,
  hint,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div role="group" aria-labelledby={id} className="pb-1 last:pb-0">
      <div className="flex items-baseline justify-between gap-3 px-2 pt-2 pb-1 text-[11px] text-muted">
        <span id={id} className="font-medium">
          {label}
        </span>
        {hint && <span>{hint}</span>}
      </div>
      {children}
    </div>
  );
}

function HitContent({ hit }: { hit: SearchHit }) {
  return (
    <>
      <HitVisual visual={hit.visual} title={hit.title} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-heading">
          {hit.title}
        </span>
        <span className="block truncate text-xs text-muted">
          {hit.subtitle}
        </span>
      </span>
      {hit.amountText && (
        <span className="money flex-none text-sm font-medium whitespace-nowrap text-heading">
          {hit.amountText}
        </span>
      )}
    </>
  );
}

function Tile({
  icon: Icon,
  className = TILE_TONE.neutral,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-7 flex-none items-center justify-center rounded-lg",
        className
      )}
    >
      <Icon className="size-3.5" />
    </span>
  );
}

/** La misma tesela (icono y tono) que lleva ese elemento en su lista. */
function HitVisual({
  visual,
  title,
}: {
  visual: SearchVisual;
  title: string;
}) {
  switch (visual.type) {
    case "account":
      return (
        <Tile
          icon={getAccountIcon(visual.icon, visual.accountType)}
          className={TILE_TONE.brand}
        />
      );
    case "contact":
      return <EntityAvatar name={title} size="sm" className="size-7" />;
    case "debt":
      return (
        <Tile
          icon={debtIcon(visual.direction)}
          className={TILE_TONE[debtTone(visual.direction, visual.status)]}
        />
      );
    case "plan":
      return (
        <Tile
          icon={planIcon(visual.kind)}
          className={TILE_TONE[planTone(visual.kind, { active: visual.active })]}
        />
      );
    case "invoice":
      return (
        <Tile
          icon={debtIcon(visual.direction)}
          className={TILE_TONE[invoiceTone(visual.direction, visual)]}
        />
      );
    case "transaction":
      return (
        <Tile
          icon={txKindIcon(visual.kind)}
          className={TX_TONE_CLASS[txTone(visual.kind, visual.amountMinor)]}
        />
      );
    case "receipt":
      return (
        <Tile
          icon={receiptIcon(visual.fileType)}
          className={TILE_TONE.brand}
        />
      );
    case "category":
      return <Tile icon={Tags} />;
    case "currency":
      return <Tile icon={Coins} />;
  }
}
