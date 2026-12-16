"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChevronRight,
  Coins,
  EllipsisVertical,
  Eye,
  EyeOff,
  Plus,
  Star,
} from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { FormError } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ListCard } from "@/components/ui/list";
import { Segmented } from "@/components/ui/segmented";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  createCurrency,
  setBaseCurrency,
  toggleCurrency,
} from "@/app/actions/currency-actions";
import { runAction } from "@/lib/run-action";
import { useUI } from "@/lib/ui-store";
import { type CurrencyKind } from "@/lib/domain";
import { cn } from "@/lib/utils";

export interface CurrencyItem {
  id: string;
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  isBase: boolean;
  active: boolean;
  kind: string;
  accountCount: number;
  denominationCount: number;
}

const DECIMAL_OPTIONS = ["0", "2", "3", "4"];

// `hint` describe la opción elegida bajo el control segmentado.
const KIND_OPTIONS: { value: CurrencyKind; label: string; hint: string }[] = [
  { value: "CASH", label: "Efectivo", hint: "con billetes y monedas" },
  {
    value: "DIGITAL",
    label: "Digital",
    hint: "solo saldo, sin denominaciones",
  },
];

// Campo con rótulo VISIBLE: los placeholders son ejemplos («Ej. MXN») y, con
// el valor escrito, ya nada decía qué era cada campo.
const FIELD = "flex min-w-0 flex-col gap-1.5";
const FIELD_LABEL = "text-sm font-medium text-ink-soft";

// Alto mínimo común a los dos estados de una fila (ver y confirmar la base):
// el del botón ⋮. Así la lista no salta al pasar de uno a otro.
const ROW = "flex min-h-11 items-center dense:min-h-9";

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Segunda línea de la fila: de lo más útil a lo menos (se trunca por la cola). */
function currencyMeta(currency: CurrencyItem): string {
  return [
    currency.name,
    currency.kind === "DIGITAL"
      ? null
      : currency.denominationCount === 0
        ? "sin denominaciones"
        : plural(currency.denominationCount, "denominación", "denominaciones"),
    currency.accountCount > 0
      ? plural(currency.accountCount, "cuenta", "cuentas")
      : null,
    currency.decimalPlaces === 0
      ? "sin decimales"
      : plural(currency.decimalPlaces, "decimal", "decimales"),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function CurrencyManager({
  currencies,
}: {
  currencies: CurrencyItem[];
}) {
  const router = useRouter();
  const { showToast } = useUI();
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [symbol, setSymbol] = useState("$");
  const [decimals, setDecimals] = useState("2");
  const [kind, setKind] = useState<CurrencyKind>("CASH");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmBaseId, setConfirmBaseId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  // La fila sigue pintando el estado viejo («Ocultar») hasta que llega el
  // refresco: mientras tanto las acciones de fila quedan bloqueadas. Antes un
  // segundo toque reenviaba el cambio y lo deshacía.
  const [refreshing, startRefresh] = useTransition();
  const rowsBusy = pendingId !== null || refreshing;

  const add = async () => {
    setSaving(true);
    setError(null);
    const result = await runAction(() =>
      createCurrency({
        code,
        name,
        symbol,
        decimalPlaces: Number(decimals),
        kind,
      })
    );
    setSaving(false);
    if (result.success) {
      showToast("Moneda creada");
      setCode("");
      setName("");
      setSymbol("$");
      setDecimals("2");
      setKind("CASH");
      router.refresh();
    } else {
      setError(result.error);
    }
  };

  const toggle = async (id: string) => {
    if (rowsBusy) return;
    setPendingId(id);
    const result = await runAction(() => toggleCurrency(id));
    if (result.success) {
      showToast(result.data.active ? "Moneda visible" : "Moneda oculta");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setPendingId(null);
  };

  const makeBase = async (id: string) => {
    if (rowsBusy) return;
    setPendingId(id);
    const result = await runAction(() => setBaseCurrency(id));
    if (result.success) {
      showToast("Moneda base actualizada");
      startRefresh(() => router.refresh());
    } else {
      showToast(result.error);
    }
    setConfirmBaseId(null);
    setPendingId(null);
  };

  const kindHint = KIND_OPTIONS.find((option) => option.value === kind)?.hint;

  return (
    // La lista va primero en el DOM y en móvil (el contenido antes que el
    // alta, que es rara); en escritorio el alta queda en la columna derecha.
    <div className="grid gap-5 @4xl/main:grid-cols-12 @4xl/main:items-start">
      <div className="min-w-0 @4xl/main:col-span-8">
        {currencies.length === 0 ? (
          <EmptyState
            compact
            icon={Coins}
            title="Sin monedas"
            description="Añade la primera con «Nueva moneda»."
          />
        ) : (
          <ListCard>
            {currencies.map((currency) => (
              <div key={currency.id} className="py-1.5 pr-2 pl-4">
                {confirmBaseId === currency.id ? (
                  <div className={cn(ROW, "gap-2")}>
                    <span className="min-w-0 flex-1 text-sm leading-5 break-words text-ink-soft">
                      ¿Consolidar los totales en {currency.code}?
                    </span>
                    <Button
                      size="sm"
                      className="flex-none"
                      disabled={rowsBusy}
                      onClick={() => void makeBase(currency.id)}
                    >
                      {pendingId === currency.id ? "Guardando…" : "Confirmar"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="flex-none"
                      disabled={rowsBusy}
                      onClick={() => setConfirmBaseId(null)}
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  // El enlace al detalle y el menú son HERMANOS (un botón
                  // dentro de un <a> no es válido).
                  <div className={cn(ROW, "gap-1")}>
                    <Link
                      href={`/monedas/${currency.id}`}
                      className="group flex min-w-0 flex-1 items-center gap-3 rounded-lg py-1 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card focus-visible:outline-none"
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-9 flex-none items-center justify-center rounded-xl font-semibold",
                          // Oculta: tesela neutra, como todo lo inactivo.
                          currency.active
                            ? "bg-chip text-brand-ink"
                            : "bg-subtle text-ink-soft",
                          // Símbolos largos («CUC$») no caben a tamaño normal.
                          currency.symbol.length > 2 ? "text-[11px]" : "text-sm"
                        )}
                      >
                        {currency.symbol}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="text-sm font-medium text-heading transition-colors group-hover:text-brand-ink">
                            {currency.code}
                          </span>
                          {currency.isBase && (
                            <Badge variant="featured">Base</Badge>
                          )}
                          {currency.kind === "DIGITAL" && (
                            <Badge variant="neutral">Digital</Badge>
                          )}
                          {!currency.active && (
                            <Badge variant="neutral">Oculta</Badge>
                          )}
                        </span>
                        <span className="block truncate text-xs text-muted">
                          {currencyMeta(currency)}
                        </span>
                      </span>
                      {/* Pista táctil de que la fila abre el detalle; con
                          ratón basta el realce del código al pasar. */}
                      <ChevronRight className="size-4 flex-none text-muted dense:hidden" />
                    </Link>

                    {currency.isBase ? (
                      // La base no se oculta ni se «hace base»: sin menú,
                      // pero con su hueco, para que las filas alineen.
                      <span
                        aria-hidden="true"
                        className="size-11 flex-none dense:size-9"
                      />
                    ) : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="flex-none"
                            disabled={rowsBusy}
                            aria-label={`Opciones de ${currency.code}`}
                          >
                            <EllipsisVertical />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-44">
                          <DropdownMenuItem
                            onSelect={() => setConfirmBaseId(currency.id)}
                          >
                            <Star />
                            Hacer base
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => void toggle(currency.id)}
                          >
                            {currency.active ? <EyeOff /> : <Eye />}
                            {currency.active ? "Ocultar" : "Mostrar"}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                )}
              </div>
            ))}
          </ListCard>
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-3 @4xl/main:col-span-4">
        <Card asChild>
          <section>
            <CardHeader>
              <CardTitle>Nueva moneda</CardTitle>
            </CardHeader>
            <form
              className="flex flex-col gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void add();
              }}
            >
              <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>Código</span>
                  <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Ej. MXN"
                    maxLength={6}
                    autoCapitalize="characters"
                    required
                  />
                </label>
                <label className={FIELD}>
                  <span className={FIELD_LABEL}>Símbolo</span>
                  <Input
                    value={symbol}
                    onChange={(e) => setSymbol(e.target.value)}
                    placeholder="$"
                    maxLength={4}
                    required
                  />
                </label>
              </div>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>Nombre</span>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Peso mexicano"
                  maxLength={60}
                  required
                />
              </label>
              {/* <div> + <span>, no <label>: un label alrededor de un grupo
                  de botones reenvía el clic al primero. */}
              <div className={FIELD}>
                <span className={FIELD_LABEL}>Clasificación</span>
                <Segmented
                  layout="fill"
                  ariaLabel="Clasificación"
                  options={KIND_OPTIONS}
                  value={kind}
                  onValueChange={setKind}
                />
                {kindHint && (
                  <p className="text-xs text-muted first-letter:uppercase">
                    {kindHint}
                  </p>
                )}
              </div>
              <label className={FIELD}>
                <span className={FIELD_LABEL}>Decimales</span>
                <Select value={decimals} onValueChange={setDecimals}>
                  <SelectTrigger variant="form" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DECIMAL_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {option === "0" ? "Sin decimales" : `${option} decimales`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
              <FormError>{error}</FormError>
              <Button
                type="submit"
                className="w-full"
                disabled={
                  saving || !code.trim() || !name.trim() || !symbol.trim()
                }
              >
                <Plus className="size-4" />
                {saving ? "Guardando…" : "Añadir moneda"}
              </Button>
            </form>
          </section>
        </Card>

        <p className="px-1 text-xs text-muted">
          La moneda base es en la que se consolidan los totales. Las tasas se
          registran por pares en{" "}
          <Link
            href="/tasas"
            className="font-semibold text-brand-ink hover:text-brand-mid"
          >
            Tasas
          </Link>
          , así que cambiar la base no invalida ninguna: solo hace falta que
          exista un par (directo o inverso) entre cada moneda y la nueva base.
        </p>
      </div>
    </div>
  );
}
