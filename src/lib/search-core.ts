// Lógica pura del buscador general (sin Prisma ni React): trocear lo que se
// teclea, comparar, puntuar y las páginas a las que se puede saltar. La usan
// el servicio (src/lib/services/search-service.ts) y el campo de la barra
// superior (src/components/global-search.tsx). Tests en search-core.test.ts.

import { normalizeText } from "@/lib/format";
import { parseAmountToMinor, PRISMA_INT_MAX } from "@/lib/money";

/** Por debajo de esto casi todo coincide: no se busca. */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 80;
/** Resultados por grupo. */
export const SEARCH_GROUP_LIMIT = 5;
const MAX_TOKENS = 6;
const MAX_VARIANTS = 60;

/** Lo que el cliente necesita para pintar la tesela de un resultado. */
export type SearchVisual =
  | { type: "account"; icon: string | null; accountType: string }
  | { type: "contact" }
  | { type: "debt"; direction: string; status: string }
  | { type: "plan"; kind: string; active: boolean }
  | { type: "invoice"; direction: string; status: string; overdue: boolean }
  | { type: "transaction"; kind: string; amountMinor: number }
  | { type: "receipt"; fileType: string | null }
  | { type: "category" }
  | { type: "currency" };

export interface SearchHit {
  id: string;
  href: string;
  title: string;
  subtitle: string;
  /** Monto ya formateado (pendiente de la deuda o factura, cuota…). */
  amountText?: string;
  visual: SearchVisual;
}

export type SearchGroupKey =
  | "accounts"
  | "contacts"
  | "debts"
  | "plans"
  | "invoices"
  | "transactions"
  | "receipts"
  | "categories"
  | "currencies";

export interface SearchGroup {
  key: SearchGroupKey;
  label: string;
  hits: SearchHit[];
  /** Hay más coincidencias de las que se devuelven. */
  hasMore: boolean;
}

/** Clave laxa: sin mayúsculas ni acentos («pena» encuentra a «Peña»). */
export function searchKey(text: string): string {
  return normalizeText(text).replace(/\s+/g, " ").trim();
}

/**
 * Palabras de una búsqueda. Un monto escrito como lo pinta la app («4 750»)
 * se junta en una sola: si no, buscaría «4» y «750» por separado.
 */
export function searchTokens(query: string): string[] {
  const joined = searchKey(query.slice(0, SEARCH_MAX_LENGTH)).replace(
    /(\d) (?=\d{3}(?!\d))/g,
    "$1"
  );
  return [...new Set(joined.split(" ").filter(Boolean))].slice(0, MAX_TOKENS);
}

/**
 * La palabra como monto en unidades menores, o null si no lo es (o si trae
 * más decimales de los que admite la moneda: 10.555 no es 10.56).
 */
export function tokenAmountMinor(
  token: string,
  decimalPlaces: number
): number | null {
  const match = /^\d+(?:[.,](\d+))?$/.exec(token);
  if (!match || (match[1] ?? "").length > decimalPlaces) return null;
  try {
    const minor = parseAmountToMinor(token, { decimalPlaces });
    return minor > 0 && minor <= PRISMA_INT_MAX ? minor : null;
  } catch {
    return null;
  }
}

export interface Searchable {
  text: readonly (string | null | undefined)[];
  /** Número de factura o referencia de pago: también casa sin separadores. */
  code?: string | null;
  phone?: string | null;
  amount?: { minor: number; decimalPlaces: number };
}

/** ¿Están TODAS las palabras, cada una en cualquiera de los campos? */
export function matchesTokens(
  tokens: readonly string[],
  { text, code, phone, amount }: Searchable
): boolean {
  const codeKey = searchKey(code ?? "");
  const haystack = [
    ...text.map((part) => searchKey(part ?? "")),
    codeKey,
    // «123 456» llega junto (`searchTokens`) y «F-2026/14» se teclea de
    // cualquier forma.
    codeKey.replace(/[^a-z0-9]/g, ""),
  ].join("\n");
  const digits = (phone ?? "").replace(/[^\d+]/g, "");
  return tokens.every(
    (token) =>
      haystack.includes(token) ||
      digits.includes(token) ||
      (amount !== undefined &&
        tokenAmountMinor(token, amount.decimalPlaces) === amount.minor)
  );
}

/**
 * Los que coinciden, con los mejores primero: título que empieza por la
 * búsqueda, luego alguna de sus palabras, luego el resto. A igualdad se
 * conserva el orden de entrada.
 */
export function rankMatches<T>(
  items: readonly T[],
  query: string,
  describe: (item: T) => Searchable & { title: string }
): T[] {
  const tokens = searchTokens(query);
  if (tokens.length === 0) return [];
  const wanted = searchKey(query);

  const scored: { item: T; score: number }[] = [];
  for (const item of items) {
    const described = describe(item);
    if (!matchesTokens(tokens, described)) continue;
    const title = searchKey(described.title);
    const score = title.startsWith(wanted)
      ? 0
      : title.split(" ").some((word) => word.startsWith(tokens[0]))
        ? 1
        : 2;
    scored.push({ item, score });
  }
  return scored.sort((a, b) => a.score - b.score).map(({ item }) => item);
}

const ACCENTED: Record<string, readonly string[]> = {
  a: ["á"],
  e: ["é"],
  i: ["í"],
  o: ["ó"],
  u: ["ú", "ü"],
};

/**
 * Grafías de una palabra ya normalizada para buscarla en la BD, que sí
 * distingue acentos: «camion» → «camion», «cámion»… «camión». En español
 * una palabra lleva como mucho una tilde, así que basta con probar una
 * vocal cada vez, con y sin una «ñ».
 */
export function accentVariants(token: string): string[] {
  const replaceAt = (word: string, index: number, letter: string) =>
    word.slice(0, index) + letter + word.slice(index + 1);

  const variants = [token];
  [...token].forEach((letter, index) => {
    if (letter === "n") variants.push(replaceAt(token, index, "ñ"));
  });
  for (const word of [...variants]) {
    [...token].forEach((letter, index) => {
      for (const accented of ACCENTED[letter] ?? []) {
        variants.push(replaceAt(word, index, accented));
      }
    });
  }
  return variants.slice(0, MAX_VARIANTS);
}

/** Páginas de la app: se resuelven en el cliente, sin esperar al servidor. */
export interface SearchPage {
  href: string;
  label: string;
  /** Otras formas de pedirla. */
  keywords: readonly string[];
}

export const SEARCH_PAGES: readonly SearchPage[] = [
  { href: "/", label: "Inicio", keywords: ["resumen", "panel"] },
  { href: "/cuentas", label: "Cuentas", keywords: ["saldos", "grupos"] },
  {
    href: "/cuentas/archivadas",
    label: "Cuentas archivadas",
    keywords: ["archivadas"],
  },
  {
    href: "/movimientos",
    label: "Movimientos",
    keywords: ["historial", "exportar", "csv"],
  },
  {
    href: "/registrar",
    label: "Registrar movimiento",
    keywords: ["nuevo gasto", "nuevo ingreso", "transferir"],
  },
  { href: "/deudas", label: "Deudas", keywords: ["por cobrar", "por pagar"] },
  {
    href: "/mensualidades",
    label: "Mensualidades",
    keywords: ["cuotas", "suscripciones"],
  },
  {
    href: "/facturas",
    label: "Facturas",
    keywords: ["recibos", "por cobrar", "por pagar"],
  },
  {
    href: "/comprobantes",
    label: "Comprobantes",
    keywords: ["recibos", "fotos de pago"],
  },
  { href: "/contactos", label: "Contactos", keywords: ["personas"] },
  {
    href: "/conteo",
    label: "Conteo de efectivo",
    keywords: ["arqueo", "contar"],
  },
  { href: "/calculadora", label: "Calculadora de efectivo", keywords: [] },
  {
    href: "/tasas",
    label: "Tasas de cambio",
    keywords: ["cambio", "conversor"],
  },
  {
    href: "/monedas",
    label: "Monedas y denominaciones",
    keywords: ["divisas", "denominaciones", "billetes"],
  },
  { href: "/categorias", label: "Categorías", keywords: [] },
  {
    href: "/perfil",
    label: "Mi perfil",
    keywords: ["perfil", "contraseña", "correo"],
  },
];

/**
 * Páginas cuyo nombre (o sinónimo) EMPIEZA por lo escrito. Van las primeras
 * del popover, así que no se cuelan por una palabra suelta: «efectivo» es
 * antes una cuenta que «Conteo de efectivo».
 */
export function matchPages(query: string): SearchPage[] {
  const wanted = searchKey(query);
  if (wanted.length < SEARCH_MIN_LENGTH) return [];
  return SEARCH_PAGES.filter((page) =>
    [page.label, ...page.keywords].some((name) =>
      searchKey(name).startsWith(wanted)
    )
  );
}
