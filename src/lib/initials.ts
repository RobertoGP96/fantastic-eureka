// Iniciales para avatares (usuario, contactos). Módulo puro, sin React: lo
// llaman tanto páginas de servidor como componentes cliente — antes había dos
// copias con resultados distintos para el mismo nombre.

/**
 * Iniciales para avatares: primera letra de la primera y la última palabra;
 * una sola palabra → sus dos primeras letras; vacío → fallback. Mayúsculas.
 */
export function initials(name: string, fallback = "?"): string {
  // NFC: un nombre que llega descompuesto («e» + acento combinante) perdería
  // el acento al quedarse solo con su primer punto de código.
  const words = name.normalize("NFC").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return fallback;

  // Array.from parte por puntos de código: un emoji o una letra fuera del
  // plano básico no se queda a medias (con `word[0]` salía un sustituto suelto).
  const first = Array.from(words[0]);
  const letters =
    words.length > 1
      ? [first[0], Array.from(words[words.length - 1])[0]]
      : first.slice(0, 2);

  return letters.join("").toUpperCase() || fallback;
}
